import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../../" + path, import.meta.url), "utf8");

test("admin user deletion releases cards linked by account_id or profile_id and clears account_id/active_mode", () => {
  const source = read("app/api/admin/users/route.ts");
  assert.match(source, /\.eq\('account_id', account_id\)/);
  assert.match(source, /\.in\('profile_id', profileIds\)/);
  assert.match(source, /account_id:\s*null/);
  assert.match(source, /active_mode:\s*null/);
  assert.match(source, /activated_at:\s*null/);
});

test("admin card release clears viewer sessions and ownership fields, and card GET avoids select('*')", () => {
  const source = read("app/api/admin/cards/route.ts");
  assert.doesNotMatch(source, /\.select\('\*,/);
  assert.doesNotMatch(source, /activation_secret_hash,[\s\S]*profiles\(/);
  assert.match(source, /\.from\('viewer_sessions'\)[\s\S]*\.delete\(\)[\s\S]*\.eq\('card_id', card_id\)/);
  assert.match(source, /account_id:\s*null/);
  assert.match(source, /active_mode:\s*null/);
  assert.match(source, /tap_count:\s*0/);
});

test("profile and QR media writes scope storage paths to the owned profileId", () => {
  const media = read("lib/profileMedia.ts");
  const profile = read("app/api/profile/route.ts");
  const links = read("app/api/links/route.ts");

  assert.match(media, /expectedProfileId\?: string/);
  assert.match(media, /!path\.startsWith\(`\$\{expectedProfileId\}\/`\)/);
  assert.match(profile, /canonicalProfileMediaUrl\(fields\.avatar_url, profileId\)/);
  assert.match(profile, /canonicalProfileMediaUrl\(fields\.banner_url, profileId\)/);
  assert.match(links, /canonicalProfileMediaUrl\(url, profile_id\)/);
});

test("profile API validates slug and supports profile creation, and links API enforces http(s) URLs", () => {
  const profile = read("app/api/profile/route.ts");
  const links = read("app/api/links/route.ts");

  assert.match(profile, /export async function POST\(/);
  assert.match(profile, /SLUG_RE\.test\(cleanSlug\)/);
  assert.match(profile, /\.eq\('deletion_status', 'ACTIVE'\)/);

  assert.match(links, /function normalizeSafeLinkUrl/);
  assert.match(links, /parsed\.protocol !== 'https:' && parsed\.protocol !== 'http:'/);
  assert.match(links, /\.eq\('deletion_status', 'ACTIVE'\)/);
});

test("signup and auth pages route magic links through /auth/callback", () => {
  for (const path of ["app/signup/page.tsx", "app/auth/page.tsx"]) {
    const source = read(path);
    assert.match(source, /\/auth\/callback\?next=/);
  }
});

test("auth callback clears pulse_activation_request cookie on root path '/'", () => {
  const callback = read("app/auth/callback/route.ts");
  assert.match(callback, /response\.cookies\.set\('pulse_activation_request', '',[\s\S]*path:\s*'\/'/);
  assert.doesNotMatch(callback, /path:\s*'\/auth\/callback'/);
});

test("expired viewer session removes both tap-only links and QR codes", () => {
  const page = read("app/p/[slug]/page.tsx");
  const matches = page.match(/link\.visibility !== 'tap' && link\.type !== 'qr'/g) || [];
  assert.equal(matches.length, 2, "expected both error and inactive session branches to strip tap links and QRs");
});

test("enterprise card endpoints check Origin on POST and avoid select('*')", () => {
  const cards = read("app/api/enterprise/cards/route.ts");
  const toggleLock = read("app/api/enterprise/cards/[id]/toggle-lock/route.ts");

  assert.doesNotMatch(cards, /\.select\('\*'\)/);
  assert.match(cards, /isAllowedOrigin\(headerStore\.get\('origin'\)\)/);
  assert.match(toggleLock, /isAllowedOrigin\(headerStore\.get\('origin'\)\)/);
});

test("activation email escapes HTML, sends plain-text fallback, and fails loudly in production when unconfigured", () => {
  const email = read("lib/email/activationEmail.ts");
  assert.match(email, /function escapeHtml/);
  assert.match(email, /function buildActivationEmailText/);
  assert.match(email, /process\.env\.NODE_ENV === 'production'[\s\S]*success:\s*false/);
});

test("launch readiness DB migration aligns grants, active_mode, FK index, and drops legacy RPCs", () => {
  const sql = read("supabase/migrations/20261205021500_launch_readiness_db_alignment.sql");
  assert.match(sql, /REVOKE ALL PRIVILEGES ON TABLE public\.hardware_cards FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /REVOKE ALL PRIVILEGES ON TABLE public\.card_taps FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /idx_activation_requests_auth_user_id/);
  assert.match(sql, /active_mode = v_request\.profile_type/);
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.activate_card\(/);
  assert.match(sql, /DROP FUNCTION IF EXISTS public\.activate_card_v2\(/);
});
