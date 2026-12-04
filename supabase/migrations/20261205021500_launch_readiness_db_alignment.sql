-- Launch readiness DB alignment, backfill, and security hardening:
-- 1. Backfill missing accounts.auth_user_id from unique auth.users email match.
-- 2. Backfill missing hardware_cards.account_id and active_mode for ACTIVE cards.
-- 3. Make hardware_cards_account_id_fkey ON DELETE SET NULL so account deletion never fails on FK.
-- 4. Add optional enterprise badge columns expected by /api/enterprise/cards.
-- 5. Update finalize_card_activation to also set hardware_cards.active_mode.
-- 6. Fix RLS policies to match accounts.auth_user_id = (select auth.uid()).
-- 7. Revoke unused authenticated SELECT grants on hardware_cards and card_taps.
-- 8. Add covering index on activation_requests(auth_user_id).
-- 9. Drop unused legacy SECURITY DEFINER RPCs.

-- 1. Backfill accounts.auth_user_id where uniquely matched by email
UPDATE public.accounts a
   SET auth_user_id = u.id
  FROM auth.users u
 WHERE a.auth_user_id IS NULL
   AND lower(u.email) = lower(a.email)
   AND NOT EXISTS (
     SELECT 1 FROM public.accounts a2 WHERE a2.auth_user_id = u.id
   );

-- 2. Backfill hardware_cards.account_id and active_mode for ACTIVE cards
UPDATE public.hardware_cards hc
   SET account_id = COALESCE(hc.account_id, p.account_id),
       active_mode = COALESCE(hc.active_mode, p.profile_type)
  FROM public.profiles p
 WHERE hc.profile_id = p.id
   AND hc.status = 'ACTIVE'
   AND (hc.account_id IS NULL OR hc.active_mode IS NULL);

-- 3. Ensure hardware_cards.account_id FK uses ON DELETE SET NULL
ALTER TABLE public.hardware_cards
  DROP CONSTRAINT IF EXISTS hardware_cards_account_id_fkey;

ALTER TABLE public.hardware_cards
  ADD CONSTRAINT hardware_cards_account_id_fkey
  FOREIGN KEY (account_id) REFERENCES public.accounts(id) ON DELETE SET NULL;

-- 4. Align optional enterprise columns used by /api/enterprise/cards
ALTER TABLE public.hardware_cards
  ADD COLUMN IF NOT EXISTS employee_name TEXT,
  ADD COLUMN IF NOT EXISTS employee_title TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT;

-- 5. Update finalize_card_activation to also set active_mode = v_request.profile_type
CREATE OR REPLACE FUNCTION public.finalize_card_activation(
  p_request_id UUID,
  p_auth_user_id UUID
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_request RECORD;
  v_auth_email TEXT;
  v_verified_at TIMESTAMPTZ;
  v_account_id UUID;
  v_account RECORD;
  v_profile_id UUID;
  v_slug_owner UUID;
  v_card RECORD;
BEGIN
  SELECT id, card_id, email, full_name, slug, profile_type, activation_secret_hash,
         status, expires_at, auth_user_id, verified_at, completed_at
    INTO v_request
    FROM public.activation_requests
   WHERE id = p_request_id
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN json_build_object('error', 'Activation request not found or expired.');
  END IF;

  IF v_request.status = 'COMPLETED' THEN
    IF v_request.auth_user_id = p_auth_user_id THEN
      RETURN json_build_object('success', true, 'already_completed', true);
    END IF;
    RETURN json_build_object('error', 'Activation request is not valid.');
  END IF;

  IF v_request.status NOT IN ('PENDING_EMAIL', 'EMAIL_VERIFIED') OR v_request.expires_at <= now() THEN
    UPDATE public.activation_requests
       SET status = 'EXPIRED'
     WHERE id = p_request_id
       AND status IN ('PENDING_EMAIL', 'EMAIL_VERIFIED');
    RETURN json_build_object('error', 'Activation request expired. Please start again.');
  END IF;

  SELECT email, email_confirmed_at
    INTO v_auth_email, v_verified_at
    FROM auth.users
   WHERE id = p_auth_user_id;

  IF NOT FOUND
     OR v_verified_at IS NULL
     OR lower(v_auth_email) <> v_request.email THEN
    RETURN json_build_object('error', 'Please verify the email used for this activation.');
  END IF;

  SELECT id, status, activation_secret_hash
    INTO v_card
    FROM public.hardware_cards
   WHERE id = v_request.card_id
   FOR UPDATE;

  IF NOT FOUND
     OR v_card.status <> 'UNCLAIMED'
     OR v_card.activation_secret_hash IS NULL
     OR v_card.activation_secret_hash <> v_request.activation_secret_hash THEN
    RETURN json_build_object('error', 'This card is no longer available to activate.');
  END IF;

  SELECT id, auth_user_id, deletion_status
    INTO v_account
    FROM public.accounts
   WHERE email = v_request.email
   FOR UPDATE;

  IF FOUND THEN
    IF v_account.deletion_status <> 'ACTIVE' THEN
      RETURN json_build_object('error', 'This account is not available for activation.');
    END IF;
    IF v_account.auth_user_id IS NOT NULL
       AND v_account.auth_user_id <> p_auth_user_id THEN
      RETURN json_build_object('error', 'This email is already connected to another login.');
    END IF;
    v_account_id := v_account.id;
  ELSE
    v_account_id := NULL;
  END IF;

  IF v_account_id IS NOT NULL THEN
    SELECT id
      INTO v_profile_id
      FROM public.profiles
     WHERE account_id = v_account_id
       AND profile_type = v_request.profile_type;
  ELSE
    v_profile_id := NULL;
  END IF;

  SELECT id
    INTO v_slug_owner
    FROM public.profiles
   WHERE slug = v_request.slug;

  IF FOUND AND (v_profile_id IS NULL OR v_slug_owner <> v_profile_id) THEN
    RETURN json_build_object('error', 'That profile link is already taken.');
  END IF;

  IF v_account_id IS NULL THEN
    INSERT INTO public.accounts (email, auth_user_id)
    VALUES (v_request.email, p_auth_user_id)
    RETURNING id INTO v_account_id;
  ELSE
    UPDATE public.accounts
       SET auth_user_id = p_auth_user_id
     WHERE id = v_account_id;
  END IF;

  IF v_profile_id IS NOT NULL THEN
    UPDATE public.profiles
       SET full_name = v_request.full_name,
           email = v_request.email,
           slug = v_request.slug,
           is_active = true
     WHERE id = v_profile_id;
  ELSE
    INSERT INTO public.profiles
      (account_id, email, full_name, slug, profile_type, is_active)
    VALUES
      (v_account_id, v_request.email, v_request.full_name, v_request.slug,
       v_request.profile_type, true)
    RETURNING id INTO v_profile_id;
  END IF;

  UPDATE public.hardware_cards
     SET status = 'ACTIVE',
         profile_id = v_profile_id,
         account_id = v_account_id,
         active_mode = v_request.profile_type,
         activated_at = now(),
         activation_secret_hash = NULL,
         activation_secret_issued_at = NULL
   WHERE id = v_request.card_id
     AND status = 'UNCLAIMED'
     AND activation_secret_hash = v_request.activation_secret_hash;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Card activation final update failed; rollback required';
  END IF;

  UPDATE public.activation_requests
     SET status = 'COMPLETED',
         auth_user_id = p_auth_user_id,
         verified_at = coalesce(v_request.verified_at, now()),
         completed_at = now()
   WHERE id = p_request_id;

  RETURN json_build_object(
    'success', true,
    'slug', v_request.slug,
    'profile_id', v_profile_id,
    'account_id', v_account_id
  );
EXCEPTION
  WHEN unique_violation THEN
    RAISE;
  WHEN lock_not_available THEN
    RETURN json_build_object('error', 'Activation is already being processed. Try again shortly.');
  WHEN OTHERS THEN
    RAISE;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.finalize_card_activation(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.finalize_card_activation(UUID, UUID) TO service_role;

-- 6. Fix RLS policies to match accounts.auth_user_id = (select auth.uid())
DROP POLICY IF EXISTS "Users can manage own account" ON public.accounts;
CREATE POLICY "Users can manage own account"
  ON public.accounts
  FOR ALL
  TO authenticated
  USING (auth_user_id = (SELECT auth.uid()))
  WITH CHECK (auth_user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "Users can insert own profile" ON public.profiles;
CREATE POLICY "Users can insert own profile"
  ON public.profiles
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.accounts
       WHERE accounts.id = profiles.account_id
         AND accounts.auth_user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can update own profile" ON public.profiles;
CREATE POLICY "Users can update own profile"
  ON public.profiles
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.accounts
       WHERE accounts.id = profiles.account_id
         AND accounts.auth_user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.accounts
       WHERE accounts.id = profiles.account_id
         AND accounts.auth_user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can manage own links" ON public.profile_links;
CREATE POLICY "Users can manage own links"
  ON public.profile_links
  FOR INSERT
  TO authenticated
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      JOIN public.accounts a ON a.id = p.account_id
       WHERE p.id = profile_links.profile_id
         AND a.auth_user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can update own links" ON public.profile_links;
CREATE POLICY "Users can update own links"
  ON public.profile_links
  FOR UPDATE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      JOIN public.accounts a ON a.id = p.account_id
       WHERE p.id = profile_links.profile_id
         AND a.auth_user_id = (SELECT auth.uid())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles p
      JOIN public.accounts a ON a.id = p.account_id
       WHERE p.id = profile_links.profile_id
         AND a.auth_user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can delete own links" ON public.profile_links;
CREATE POLICY "Users can delete own links"
  ON public.profile_links
  FOR DELETE
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      JOIN public.accounts a ON a.id = p.account_id
       WHERE p.id = profile_links.profile_id
         AND a.auth_user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can view own hardware cards" ON public.hardware_cards;
CREATE POLICY "Users can view own hardware cards"
  ON public.hardware_cards
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.accounts a
       WHERE a.id = hardware_cards.account_id
         AND a.auth_user_id = (SELECT auth.uid())
    )
  );

DROP POLICY IF EXISTS "Users can view own tap telemetry" ON public.card_taps;
CREATE POLICY "Users can view own tap telemetry"
  ON public.card_taps
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles p
      JOIN public.accounts a ON a.id = p.account_id
       WHERE p.id = card_taps.profile_id
         AND a.auth_user_id = (SELECT auth.uid())
    )
  );

-- 7. Revoke unused direct browser SELECT grants on hardware_cards and card_taps
-- (Dashboard telemetry is served exclusively by /api/dashboard/telemetry via service_role.)
REVOKE ALL PRIVILEGES ON TABLE public.hardware_cards FROM PUBLIC, anon, authenticated;
REVOKE ALL PRIVILEGES ON TABLE public.card_taps FROM PUBLIC, anon, authenticated;

-- 8. Add covering index for activation_requests(auth_user_id) foreign key
CREATE INDEX IF NOT EXISTS idx_activation_requests_auth_user_id
  ON public.activation_requests(auth_user_id);

-- 9. Drop unused legacy RPCs
DROP FUNCTION IF EXISTS public.activate_card(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.activate_card_v2(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID);
DROP FUNCTION IF EXISTS public.get_or_create_account(TEXT);
DROP FUNCTION IF EXISTS public.increment_tap_count(UUID);
