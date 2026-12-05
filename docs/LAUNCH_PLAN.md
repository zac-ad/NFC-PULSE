# PULSE — Launch Plan & Product Decisions

Updated: 2026-12-05
Status: **v1.0 plan locked by owner. Not built yet.** Build only when the owner says go.

---

## 1. Target user flow (approved for v1.0)

Example: Zac buys a PULSE card.

1. **Tap unclaimed card** → phone opens `/t/[code]` → lands directly on **one** activation screen.
   - No Personal/Professional onboarding picker. Mode switching lives in the dashboard.
2. **Activation screen** (single step):
   - Card code (pre-filled from the NFC URL, locked)
   - Packaging activation code (`XXXX-XXXX-XXXX-XXXX`, printed inside the packaging sleeve)
   - Full name, email, PULSE link (`<slug>`), Terms consent
   - **Activate**
   - *(If Zac is already signed in with a verified email, he skips email verification and pairs the card immediately with just the packaging code.)*
3. **Verification screen** → shows the exact email, a **6-digit code input**, Resend button, and "Wrong email? Edit".
4. **One email from PULSE** → displays a bold **6-digit verification code** at the top plus a backup clickable link underneath.
   - Typing the 6 digits (or clicking the link) verifies the email, creates Zac's account and **both** profiles (`Professional` at `/p/<slug>` active by default, `Personal` at `/p/<slug>-personal`), activates the card, logs him in inside the **same browser tab**, and opens `/dashboard`.
5. **Dashboard** → Zac sees **`Card Broadcasts: [ Professional | Personal ]`** at the top, can flip his physical card's active mode immediately, click **"Preview live card"** to see the visitor view, edit either profile, or toggle **Freeze card** (`Active` ↔ `Frozen`) if his card is lost.
6. **Tapping the card afterward:**
   - On Zac's own phone (signed in) → `/dashboard`
   - On anyone else's phone → Zac's live profile for the **currently active mode** (with a subtle `Sign in` link in the footer for expired owner sessions)

---

## 2. Locked v1.0 product decisions

| # | Decision | Details |
|---|---|---|
| D1 | **Single-step `/activate` + auto-create both profiles** | Remove the Step 1 Personal/Professional picker on `/activate`. On activation with handle `<slug>`, automatically create **both** `Professional` (`/p/<slug>`, active by default) and `Personal` (`/p/<slug>-personal` or collision-safe fallback) pre-filled with name/email so mode switching in `/dashboard` works immediately on first run. |
| D2 | **One packaging activation code system (`XXXX-XXXX-XXXX-XXXX`)** | One single-use code printed on an insert **inside** the packaging sleeve (never visible from outside). Newly generated codes use 16 uppercase unambiguous characters (`XXXX-XXXX-XXXX-XXXX`, excluding `0/O/1/I/L`), normalized on input (ignoring dashes/spaces/case). Existing 43-char base64url codes remain supported. Admin **"Issue new code"** is the support/recovery path (no separate second system). |
| D3 | **6-digit email verification code + backup link** | Activation emails put a bold **6-digit code** at the top alongside the clickable link below so mobile users can verify in the exact same browser tab where NFC opened `/activate` (avoiding split-browser cookie loss between iOS Safari / Android Chrome / in-app browsers). |
| D4 | **Stay on Gmail SMTP for v1.0 launch; custom domain + Resend soon** | Launch on \$0 using **Gmail SMTP (`pulse.companynfc@gmail.com`)** (up to 500 emails/day, already configured on Vercel + Supabase). Upgrade to a custom domain + Resend Free Plan (considering **GitHub Student Developer Pack** free domain) soon after launch. |
| D5 | **Dashboard Live Card Mode Switch + Visitor Preview** | Top-of-dashboard `Card Broadcasts: [ Professional | Personal ]` control updates `hardware_cards.active_mode` and `profile_id` atomically (verified server-side by `account_id`), clears active `viewer_sessions` for that card on switch, and includes a **"Preview live card"** button so owners can check what visitors see. |
| D6 | **Inactive mode privacy (Independent direct URLs)** | Physical card tap (`/t/[code]`) strictly opens the active mode and unlocks private contact/QR details for 30 minutes. Direct URLs (`/p/<slug>`) remain controlled by each profile's own Public/Private toggle (public layer only — never exposing phone, email, or payment QRs without an active card tap). |
| D7 | **Self-serve Freeze Card in `/dashboard`** | Owners get a simple `Active` ↔ `Frozen` (`ACTIVE` ↔ `LOCKED`) toggle in `/dashboard` so lost cards can be locked immediately without waiting on admin support. |
| D8 | **One primary card UI for v1.0 + Instant Pairing + Unified Sign-in** | Keep `/dashboard` focused on one card for v1.0. Already-signed-in users pair an unclaimed card instantly with just the packaging code. Collapse `/portal/personal/login`, `/portal/professional/login`, `/signup`, and `/auth` into **one** unified Sign-in page, and add a subtle `Sign in` link in the `/p/[slug]` footer for expired owner sessions. Owner tap check in `/t/[code]` checks `card.account_id` directly. |

---

## 3. Launch cutline: v1.0 vs. v1.1

### Build for Launch (v1.0)
1. **Single-step `/activate` + `XXXX-XXXX-XXXX-XXXX` packaging codes + 6-digit code verification** (keeping backup clickable link and legacy 43-char code compatibility).
2. **Auto-create both profiles** (`<slug>` Professional active + `<slug>-personal` Personal) on activation.
3. **Top-of-dashboard Live Card Mode Switch** (`Professional` ↔ `Personal`, atomic update + `viewer_sessions` cleanup) + **"Preview live card"** + **Freeze card** toggle (`ACTIVE` ↔ `LOCKED`).
4. **`/t/[code]` routing by `active_mode`** (with `card.account_id` owner verification) + **instant card pairing** for already-signed-in users.
5. **Single unified Sign-in page** (retiring the Personal/Professional portal login split, `/signup`, `/auth` redirects) + subtle footer `Sign in` link on `/p/[slug]`.
6. **End-to-end verification on real iOS and Android phones** (activation via Gmail SMTP, 6-digit code, dashboard mode switch, Freeze card, owner tap, visitor tap, Save to Contacts, QR fallback).

### Parked for Post-Launch (v1.1+)
- **Custom domain + Resend Free Plan** (via **GitHub Student Developer Pack** free domain or paid domain) for both Vercel activation emails and Supabase Custom SMTP.
- **"Share yours back" two-way contact exchange** — optional 2-field prompt after "Save to Contacts" so owners capture visitor info in `/dashboard`.
- **Multi-card selector UI** — managing multiple physical cards/stickers under one account.
- **Scheduled mode auto-switching** (e.g. Professional during work hours, Personal after hours).
- **Per-mode tap analytics breakdown** and inline admin Activations support tools (resend/cancel/re-issue).
- **Housekeeping**: `npm audit` dependency updates, `<img>` → optimized images, ESLint warning cleanup.

---

## 4. Known current state (2026-12-05)

- **`main` @ `f0cc32d`**: launch-readiness DB alignment, security hardening, activation/dashboard UX fixes, and initial launch plan doc. **98/98 tests passing**, lint 0 errors, TypeScript clean, production build passing.
- **Email (v1.0 launch setup)**: activation via Gmail SMTP (`pulse.companynfc@gmail.com`) on Vercel; Supabase Auth Custom SMTP set to the same address. Planned future upgrade to custom domain + Resend Free Plan via GitHub Student Developer Pack (D4).
- **Unclaimed card `PULSE-YVD7SKCAV2EQV-KHNYVD7SKCAV2`**: has no activation secret hash yet — issue one in `/admin` before packaging/selling it.
- **`shaneyumica2@gmail.com`**: has an active profile (`/p/cedireko-films`), while card `PULSE-MG7YNJHNFU6PA-F6XMG7YNJHNFU` is still `UNCLAIMED` (v1.0 instant pairing solves this cleanly).
