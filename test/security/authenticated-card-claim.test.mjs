import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../../" + path, import.meta.url), "utf8");

test("authenticated card claim API enforces IP + user rate limits, verified email, secret hashing, and atomic RPC", () => {
  const source = read("app/api/activate/claim/route.ts");
  const ipRateLimitIdx = source.indexOf("checkRateLimit(`card-claim-ip:${ip}`, 5, 600)");
  const userRateLimitIdx = source.indexOf("checkRateLimit(`card-claim-user:${user.id}`, 5, 600)");
  const rpcIdx = source.indexOf("supabaseAdmin.rpc('claim_card_for_authenticated_user'");

  assert.ok(ipRateLimitIdx >= 0, "expected IP rate limit");
  assert.ok(userRateLimitIdx > ipRateLimitIdx, "expected per-user rate limit after IP rate limit");
  assert.ok(rpcIdx > userRateLimitIdx, "expected RPC call after both rate limits");
  assert.match(source, /!user\?\.id \|\| !user\.email \|\| !user\.email_confirmed_at/);
  assert.match(source, /hashActivationSecret\(cleanSecret\)/);
  assert.match(source, /p_activation_secret_hash/);
  assert.match(source, /pulse_activation_request/);
});

test("claim_card_for_authenticated_user migration enforces UNCLAIMED, single-use secret, SECURITY DEFINER, and service_role only", () => {
  const sql = read("supabase/migrations/20261205224500_authenticated_instant_card_claim.sql");
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.claim_card_for_authenticated_user/);
  assert.match(sql, /SECURITY DEFINER/);
  assert.match(sql, /SET search_path = ''/);
  assert.match(sql, /v_card\.status <> 'UNCLAIMED'/);
  assert.match(sql, /activation_secret_hash = NULL/);
  assert.match(sql, /activation_secret_issued_at = NULL/);
  assert.match(sql, /REVOKE EXECUTE ON FUNCTION public\.claim_card_for_authenticated_user\(TEXT, TEXT, UUID\) FROM PUBLIC, anon, authenticated/);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.claim_card_for_authenticated_user\(TEXT, TEXT, UUID\) TO service_role/);
});

test("activate page supports instant pairing for signed-in users and sign-out escape hatch for gifting", () => {
  const source = read("app/activate/page.tsx");
  assert.match(source, /fetch\('\/api\/activate\/claim'/);
  assert.match(source, /Gifting or using another email\? Sign out/);
  assert.match(source, /supabase\.auth\.signOut\(\)/);
});

test("card tap route checks card.account_id in owner detection", () => {
  const source = read("app/t/[code]/route.ts");
  assert.match(source, /account\.id === card\.account_id \|\| account\.id === card\.profiles\?\.account_id/);
});
