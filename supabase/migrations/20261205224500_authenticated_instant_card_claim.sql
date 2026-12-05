-- Atomic instant card claiming for already-authenticated users with verified emails.
-- Eliminates the redirect/re-verification loop when a signed-in user taps an unclaimed card
-- or clicks "Pair card" from /dashboard.

CREATE OR REPLACE FUNCTION public.claim_card_for_authenticated_user(
  p_card_code TEXT,
  p_activation_secret_hash TEXT,
  p_auth_user_id UUID
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_auth_email TEXT;
  v_verified_at TIMESTAMPTZ;
  v_email TEXT;
  v_card RECORD;
  v_account RECORD;
  v_account_id UUID;
  v_profile RECORD;
  v_base_slug TEXT;
  v_slug TEXT;
  v_default_name TEXT;
BEGIN
  IF coalesce(trim(p_card_code), '') = ''
     OR coalesce(trim(p_activation_secret_hash), '') = ''
     OR p_auth_user_id IS NULL THEN
    RETURN json_build_object('error', 'Invalid activation details.');
  END IF;

  IF p_activation_secret_hash !~ '^[a-fA-F0-9]{64}$' THEN
    RETURN json_build_object('error', 'Invalid activation credential.');
  END IF;

  SELECT email, email_confirmed_at
    INTO v_auth_email, v_verified_at
    FROM auth.users
   WHERE id = p_auth_user_id;

  IF NOT FOUND
     OR v_verified_at IS NULL
     OR coalesce(trim(v_auth_email), '') = '' THEN
    RETURN json_build_object('error', 'Please sign in with a verified email to pair this card.');
  END IF;

  v_email := lower(trim(v_auth_email));

  SELECT id, status, activation_secret_hash
    INTO v_card
    FROM public.hardware_cards
   WHERE card_code = upper(trim(p_card_code))
   FOR UPDATE NOWAIT;

  IF NOT FOUND
     OR v_card.status <> 'UNCLAIMED'
     OR v_card.activation_secret_hash IS NULL
     OR lower(v_card.activation_secret_hash) <> lower(trim(p_activation_secret_hash)) THEN
    RETURN json_build_object('error', 'Card could not be verified. Check your card code and activation secret.');
  END IF;

  SELECT id, auth_user_id, deletion_status
    INTO v_account
    FROM public.accounts
   WHERE lower(email) = v_email
   FOR UPDATE;

  IF FOUND THEN
    IF v_account.deletion_status <> 'ACTIVE' THEN
      RETURN json_build_object('error', 'This account is not available for card pairing.');
    END IF;
    IF v_account.auth_user_id IS NOT NULL
       AND v_account.auth_user_id <> p_auth_user_id THEN
      RETURN json_build_object('error', 'This email is already connected to another login.');
    END IF;
    v_account_id := v_account.id;
    IF v_account.auth_user_id IS NULL THEN
      UPDATE public.accounts
         SET auth_user_id = p_auth_user_id
       WHERE id = v_account_id;
    END IF;
  ELSE
    INSERT INTO public.accounts (email, auth_user_id, deletion_status)
    VALUES (v_email, p_auth_user_id, 'ACTIVE')
    RETURNING id INTO v_account_id;
  END IF;

  SELECT id, slug, profile_type
    INTO v_profile
    FROM public.profiles
   WHERE account_id = v_account_id
   ORDER BY CASE WHEN profile_type = 'PROFESSIONAL' THEN 0 ELSE 1 END
   LIMIT 1;

  IF NOT FOUND THEN
    v_default_name := coalesce(nullif(trim(split_part(v_email, '@', 1)), ''), 'PULSE Member');
    v_base_slug := trim(both '-' FROM regexp_replace(lower(split_part(v_email, '@', 1)), '[^a-z0-9]+', '-', 'g'));
    IF v_base_slug IS NULL OR length(v_base_slug) < 2 THEN
      v_base_slug := 'pulse-user';
    END IF;
    v_base_slug := left(v_base_slug, 40);
    v_slug := v_base_slug;

    IF EXISTS (SELECT 1 FROM public.profiles WHERE slug = v_slug) THEN
      v_slug := left(v_base_slug, 40) || '-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6);
    END IF;

    INSERT INTO public.profiles
      (account_id, email, full_name, slug, profile_type, is_active)
    VALUES
      (v_account_id, v_email, v_default_name, v_slug, 'PROFESSIONAL', true)
    RETURNING id, slug, profile_type INTO v_profile;
  END IF;

  UPDATE public.hardware_cards
     SET status = 'ACTIVE',
         profile_id = v_profile.id,
         account_id = v_account_id,
         active_mode = v_profile.profile_type,
         activated_at = now(),
         activation_secret_hash = NULL,
         activation_secret_issued_at = NULL
   WHERE id = v_card.id
     AND status = 'UNCLAIMED'
     AND activation_secret_hash = v_card.activation_secret_hash;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Card claim update failed';
  END IF;

  UPDATE public.activation_requests
     SET status = 'COMPLETED',
         auth_user_id = p_auth_user_id,
         verified_at = coalesce(verified_at, now()),
         completed_at = now()
   WHERE card_id = v_card.id
     AND lower(email) = v_email
     AND status IN ('PENDING_EMAIL', 'EMAIL_VERIFIED');

  UPDATE public.activation_requests
     SET status = 'CANCELLED'
   WHERE card_id = v_card.id
     AND status = 'PENDING_EMAIL';

  RETURN json_build_object(
    'success', true,
    'slug', v_profile.slug,
    'profile_id', v_profile.id,
    'account_id', v_account_id
  );
EXCEPTION
  WHEN lock_not_available THEN
    RETURN json_build_object('error', 'This card is being processed. Try again shortly.');
  WHEN OTHERS THEN
    RAISE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.claim_card_for_authenticated_user(TEXT, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_card_for_authenticated_user(TEXT, TEXT, UUID) TO service_role;
