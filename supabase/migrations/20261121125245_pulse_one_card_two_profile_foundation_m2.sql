-- Synced from live Supabase migration 20261121125245 (pulse_one_card_two_profile_foundation_m2)

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'profiles_account_profile_type_unique'
       AND conrelid = 'public.profiles'::regclass
  ) THEN
    ALTER TABLE public.profiles
      ADD CONSTRAINT profiles_account_profile_type_unique
      UNIQUE (account_id, profile_type);
  END IF;
END;
$$;

ALTER TABLE public.hardware_cards
  ADD COLUMN IF NOT EXISTS account_id UUID REFERENCES public.accounts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS active_mode TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'hardware_cards_active_mode_check'
       AND conrelid = 'public.hardware_cards'::regclass
  ) THEN
    ALTER TABLE public.hardware_cards
      ADD CONSTRAINT hardware_cards_active_mode_check
      CHECK (active_mode IS NULL OR active_mode IN ('PERSONAL', 'PROFESSIONAL'));
  END IF;
END;
$$;
