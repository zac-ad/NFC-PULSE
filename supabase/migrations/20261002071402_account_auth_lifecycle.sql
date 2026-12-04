-- Synced from live Supabase migration 20261002071402 (account_auth_lifecycle)
-- Idempotent so fresh environments match production schema.

ALTER TABLE public.accounts
  ADD COLUMN IF NOT EXISTS auth_user_id UUID,
  ADD COLUMN IF NOT EXISTS deletion_status TEXT NOT NULL DEFAULT 'ACTIVE';

UPDATE public.accounts a
   SET auth_user_id = u.id
  FROM auth.users u
 WHERE a.auth_user_id IS NULL
   AND lower(u.email) = lower(a.email);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'accounts_auth_user_id_fkey'
       AND conrelid = 'public.accounts'::regclass
  ) THEN
    ALTER TABLE public.accounts
      ADD CONSTRAINT accounts_auth_user_id_fkey
      FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'accounts_deletion_status_check'
       AND conrelid = 'public.accounts'::regclass
  ) THEN
    ALTER TABLE public.accounts
      ADD CONSTRAINT accounts_deletion_status_check
      CHECK (deletion_status IN ('ACTIVE', 'DELETING'));
  END IF;
END;
$$;

CREATE UNIQUE INDEX IF NOT EXISTS accounts_auth_user_id_key
  ON public.accounts(auth_user_id);
