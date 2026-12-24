import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../../" + path, import.meta.url), "utf8");

test("enterprise card provisioning links a live profile so /t/[code] works on tap", () => {
  const source = read("app/api/enterprise/cards/route.ts");
  assert.match(source, /profile_id:\s*linkedProfileId/);
  assert.match(source, /account_id:\s*linkedAccountId/);
  assert.match(source, /active_mode:\s*'PROFESSIONAL'/);
});

test("enterprise logout route checks Origin and clears org session cookie", () => {
  const logout = read("app/api/enterprise/logout/route.ts");
  const ui = read("app/enterprise/dashboard/EnterpriseDashboardClient.tsx");
  assert.match(logout, /isAllowedOrigin\(headerStore\.get\('origin'\)\)/);
  assert.match(logout, /maxAge:\s*0/);
  assert.match(ui, /\/api\/enterprise\/logout/);
});

test("admin disable and enterprise lock purge active viewer sessions immediately", () => {
  const adminCards = read("app/api/admin/cards/route.ts");
  const disableSection = adminCards.slice(
    adminCards.indexOf("if (action === 'disable')"),
    adminCards.indexOf("if (action === 'enable')")
  );
  assert.match(disableSection, /\.from\('viewer_sessions'\)[\s\S]*\.delete\(\)[\s\S]*\.eq\('card_id', card_id\)/);

  const toggleLock = read("app/api/enterprise/cards/[id]/toggle-lock/route.ts");
  assert.match(toggleLock, /nextStatus === 'LOCKED'[\s\S]*\.from\('viewer_sessions'\)[\s\S]*\.delete\(\)[\s\S]*\.eq\('card_id', id\)/);
});

test("activation verify and admin user deletion avoid hardcoded 1000-user single-page listUsers cap", () => {
  const verify = read("app/api/activate/verify/route.ts");
  const adminUsers = read("app/api/admin/users/route.ts");

  assert.match(verify, /auth_user_id/);
  assert.doesNotMatch(verify, /perPage:\s*1000/);

  assert.match(adminUsers, /select\('id, email, auth_user_id'\)/);
  assert.match(adminUsers, /releasedCards/);
  assert.doesNotMatch(adminUsers, /perPage:\s*1000/);
});

test("POST /api/links signs QR media URLs before returning to dashboard", () => {
  const links = read("app/api/links/route.ts");
  const postSection = links.slice(links.indexOf("export async function POST("));
  assert.match(postSection, /signedProfileMediaUrl\(data\.url, 3600\)/);
});

test("POST /api/activate checks slug conflict upfront and prefers canonical NEXT_PUBLIC_SITE_URL", () => {
  const activate = read("app/api/activate/route.ts");
  assert.match(activate, /That PULSE link is already taken/);
  assert.match(activate, /process\.env\.NEXT_PUBLIC_SITE_URL/);
});

test("PATCH /api/profile clamps string fields and validates is_active boolean", () => {
  const profile = read("app/api/profile/route.ts");
  const patchSection = profile.slice(profile.indexOf("export async function PATCH("));
  assert.match(patchSection, /typeof fields\.is_active !== 'boolean'/);
  assert.match(patchSection, /\.slice\(0,\s*500\)/);
});

test("public profile layout metadata queries only public profile columns", () => {
  const layout = read("app/p/[slug]/layout.tsx");
  assert.match(layout, /export async function generateMetadata/);
  const selectMatch = layout.match(/\.select\(['"]([^'"]+)['"]\)/);
  assert.ok(selectMatch, "expected explicit profile column selection");
  assert.doesNotMatch(selectMatch[1], /\bphone\b|\bemail\b/);
});

test("landing page nav has blurred scrim, tap card is keyboard-accessible, and /p/[slug] private card has escape links", () => {
  const landing = read("app/page.tsx");
  assert.match(landing, /<nav className="fixed top-0 left-0 right-0 z-50 bg-\[#0a0a0a\]\/85 backdrop-blur-md/);
  assert.match(landing, /<button[\s\S]*?onClick=\{handleTap\}[\s\S]*?aria-pressed=/);

  const profilePage = read("app/p/[slug]/page.tsx");
  const privateSection = profilePage.slice(profilePage.indexOf("Profile Private"));
  assert.match(privateSection, /Return home/);
  assert.match(privateSection, /Go to portal/);
});
