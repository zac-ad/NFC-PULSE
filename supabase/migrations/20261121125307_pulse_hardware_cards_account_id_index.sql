-- Synced from live Supabase migration 20261121125307 (pulse_hardware_cards_account_id_index)
CREATE INDEX IF NOT EXISTS idx_hardware_cards_account_id
  ON public.hardware_cards(account_id);
