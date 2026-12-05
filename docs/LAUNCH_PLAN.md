# PULSE — Launch Plan & Product Decisions

Updated: 2026-12-05
Status: **Brainstorm / approved direction. Not built yet.** Build only when the owner says go.

---

## 1. Target user flow (approved by owner)

Example: Zac buys a PULSE card.

1. **Tap unclaimed card** → phone opens `/t/[code]` → lands on **one** activation screen.
   - No Personal/Professional picker. That choice moves to the dashboard.
2. **Activation screen** (single step):
   - Card code (pre-filled from the NFC URL, locked)
   - Packaging activation code (printed on the card packaging)
   - Full name, email, PULSE link (slug), Terms consent
   - **Activate**
3. **"Check your email"** screen → shows the exact email, Resend button, "Wrong email? Edit".
4. **One email from PULSE** → one click verifies email, creates the account, activates the card, signs Zac in, and opens `/dashboard`.
5. **Dashboard** → Zac customizes his profile and **switches the card between Professional and Personal** whenever he wants.
6. **Tapping the card afterward:**
   - On Zac's own phone (signed in) → `/dashboard`
   - On anyone else's phone → Zac's live profile for the **currently active mode**

## 2. Approved decisions

| # | Decision | Notes |
|---|---|---|
| D1 | Remove the Personal/Professional onboarding step from `/activate` | Account starts with one profile (default Professional); mode is managed in dashboard |
| D2 | **One activation code system** | The code printed on packaging *is* the admin-generated activation secret. Admin "Issue new code" is the recovery path (lost packaging, trouble). No separate second system. |
| D3 | User self-activates without admin involvement | Admin only steps in for support |
| D4 | One email, one click → dashboard | Already built (1-click activation) |
| D5 | Dashboard controls which mode the physical card broadcasts | Uses `hardware_cards.active_mode` + `profile_id` (columns already live and backfilled) |
| D6 | Owner tap → dashboard, visitor tap → live profile | Already built in `/t/[code]`; harden owner check to use `card.account_id` |

## 3. Build backlog (prioritized)

### P0 — Required before public launch
1. **Single-step `/activate`** — remove Step 1 mode picker; relabel field to "Packaging activation code".
2. **Readable packaging codes** — new codes as uppercase grouped format without confusing characters (e.g. `ABCD-EFGH-JKLM-NPQR-STUV`), normalized on input (case/spaces/dashes). Old 43-char codes keep working. *(Skip if codes will only ever be printed as QR.)*
3. **Card mode switch in `/dashboard`** — "Live on card: Professional | Personal".
   - Server endpoint updates `active_mode` + `profile_id` atomically, ownership verified by `account_id`.
   - Clears active `viewer_sessions` for that card on switch (visitor of old mode can't stay connected).
   - Switching to a mode with no profile → prompt to create it (prefill name, suggest slug like `zac-personal`).
4. **`/t/[code]` uses `active_mode`** — resolve visitor profile from the card's active mode; owner check via `card.account_id` → `accounts.auth_user_id`.
5. **Instant pairing for signed-in users** — if already signed in with a verified email, pairing a new card needs only the packaging code (no extra email).
6. **One sign-in screen** — retire the `/portal/personal` vs `/portal/professional` split (contradicts D1/D5). One "Sign in with email" page; `/signup`, `/auth`, `/portal/*` redirect to it.
7. **Full end-to-end test on real phones** (iPhone + Android): activation, email, dashboard, mode switch, owner tap, visitor tap, Save to Contacts, QR fallback.

### P1 — Strongly recommended for launch week
8. **Custom domain email** (e.g. `hello@<domain>`) via Resend + Supabase SMTP — Gmail SMTP works but risks Spam/limits at scale.
9. **Owner lost-card controls** — "Lock card" / "Unlock" from dashboard (today only admin/enterprise can).
10. **Admin support tools** — on Activations tab: resend verification email, cancel stuck request, issue new code inline.
11. **"Is this your card? Sign in"** subtle link on the live profile — for owners whose session expired (otherwise they see their own public profile).
12. **Welcome content in the activation email / dashboard first-run** — one short hint: "Switch what your card shows here."

### P2 — After launch
13. Tap analytics per mode.
14. Scheduled auto-switch (e.g. Professional 9–6, Personal after hours).
15. `npm audit` cleanup, `<img>` → optimized images, lint warnings.

## 4. Open questions (owner to decide)

- **Q1 Packaging code format:** short readable code printed as text, QR only, or both?
- **Q2 Default mode on activation:** Professional by default (proposed), or let the user pick inside the dashboard on first visit?
- **Q3 Inactive mode privacy:** When the card is in Professional mode, should `/p/<personal-slug>` still be publicly reachable by direct link? Options: (a) always public, (b) only reachable via card tap while active, (c) per-profile toggle.
- **Q4 Owner session length:** how long should "tap my own card → dashboard" keep working before re-login?
- **Q5 Second card:** can one account own multiple physical cards (e.g. replacement or spare)?

## 5. Known current state (2026-12-05)

- `main` @ `5913645`: launch-readiness DB alignment, security hardening, activation/dashboard UX fixes. 98/98 tests, build passing.
- Email: activation via Gmail SMTP (`pulse.companynfc@gmail.com`) on Vercel; Supabase Auth custom SMTP set to the same address.
- Unclaimed card `PULSE-YVD7SKCAV2EQV-KHNYVD7SKCAV2` has no activation code yet — issue one in `/admin` before selling it.
- `shaneyumica2@gmail.com` has a profile (`/p/cedireko-films`) but card `PULSE-MG7YNJHNFU6PA-F6XMG7YNJHNFU` is still unclaimed (signup ≠ card pairing). Backlog item 5 solves this case.
