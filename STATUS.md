# PULSE — Current Status

Updated: 2026-12-05

## Live / Completed on `main`
- **1-click email-verified card activation** is merged and live on `main`:
  - `/api/activate` validates Card Code + packaging Activation Secret, creates a `PENDING_EMAIL` request, issues a hashed 32-byte single-use token (30-min expiry), and sends a verification email.
  - `/activate/verify` + `/api/activate/verify` consumes the token, creates/confirms the Supabase Auth user, establishes a login session automatically (no second email), finalizes card activation (`finalize_card_activation`), and redirects straight to `/dashboard?activated=1`.
  - `/activate` pending screen displays the recipient email, supports **Resend verification email**, and lets users fix an email typo without retyping the form.
- **Email delivery**:
  - Activation emails use Resend when `RESEND_API_KEY` + `EMAIL_FROM` are configured, with Gmail/SMTP fallback (`SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM`) via Nodemailer (`pulse.companynfc@gmail.com`). Production fails loudly instead of silently simulating if unconfigured.
  - Supabase Auth Custom SMTP is configured with `pulse.companynfc@gmail.com` for login/signup magic links.
- **Admin Dashboard (`/admin`)**:
  - Added **Activations** audit tab tracking live `activation_requests` states (`PENDING_EMAIL`, `EMAIL_VERIFIED`, `COMPLETED`, `EXPIRED`, `CANCELLED`).
  - Fixed Admin User Delete and Card Release to clear `account_id`, `active_mode`, `activated_at`, `tap_count`, `pending_card_code`, and active `viewer_sessions`.
  - Removed `SELECT *` secret hash exposure on `/api/admin/cards` and `/api/enterprise/cards`.
- **Signup, Auth & Dashboard UX**:
  - `/signup` and `/auth` now route magic links through `/auth/callback`.
  - `/api/profile` auto-initializes active `accounts` rows for authenticated users and supports `POST /api/profile` so users can create their initial or second (`PERSONAL` / `PROFESSIONAL`) profile directly from `/dashboard`.
  - `/login`, `/portal/personal/login`, and `/portal/professional/login` show clear user-facing errors when no account exists yet.
- **Database alignment & security hardening (live Supabase + repo synced)**:
  - Synced historical live migrations (`20261002071402`, `20261121125245`, `20261121125307`) into `supabase/migrations/`.
  - Applied `20261205021500_launch_readiness_db_alignment.sql`: backfilled `accounts.auth_user_id` and `hardware_cards.account_id`/`active_mode`, made `hardware_cards.account_id` FK `ON DELETE SET NULL`, updated `finalize_card_activation` to set `active_mode`, fixed RLS policies to check `accounts.auth_user_id = (select auth.uid())`, revoked direct `authenticated` SELECT on `hardware_cards` and `card_taps`, indexed `activation_requests(auth_user_id)`, and dropped unused legacy RPCs.
  - Hardened media path scoping to `${profileId}/` (anti-IDOR), slug and URL protocol validation, `/auth/callback` cookie clearing (`path: '/'`), and expired viewer-session tap-link cleanup.

## Remaining / Next
1. **End-to-end live test**: Verify one fresh card activation from `/activate` → email click → `/dashboard?activated=1` → live card tap as visitor.
2. **Re-issue activation secret for unclaimed card `PULSE-YVD7SKCAV2EQV-KHNYVD7SKCAV2`** in `/admin` when ready to print its packaging secret.
3. **Custom domain + Resend**: When ready for broader customer rollout, replace `@gmail.com` SMTP with a verified custom domain on Resend + Supabase SMTP for reliable Primary-inbox deliverability.
4. **One Card, Two Modes switching**: Wire `hardware_cards.active_mode` switching into `/dashboard` and `/t/[code]` so one physical card flips live between Personal and Professional profiles.
5. **Housekeeping**: Address `npm audit` vulnerabilities when convenient.
