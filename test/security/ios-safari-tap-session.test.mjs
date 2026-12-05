import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../../" + path, import.meta.url), "utf8");

test("tap route commits __Host- viewer session cookie on a 200 HTML handoff for iOS Safari without leaking token", () => {
  const source = read("app/t/[code]/route.ts");
  assert.match(source, /new NextResponse\(html,\s*\{[\s\S]*status:\s*200/);
  assert.match(source, /'Content-Type':\s*'text\/html; charset=utf-8'/);
  assert.match(source, /'Cache-Control':\s*'private, no-store, max-age=0'/);
  assert.match(source, /window\.location\.replace\(/);
  assert.match(source, /response\.cookies\.set\('__Host-pulse_viewer_session', viewerToken/);
  // Ensure the raw viewerToken is never interpolated into html or targetPath
  const htmlLine = source.split("\n").find((l) => l.includes("const html =")) || "";
  const targetLine = source.split("\n").find((l) => l.includes("const targetPath =")) || "";
  assert.doesNotMatch(htmlLine, /viewerToken/);
  assert.doesNotMatch(targetLine, /viewerToken/);
});

test("viewer-session route clears __Host- cookie with Secure and Path=/ instead of bare cookies.delete", () => {
  const source = read("app/api/viewer-session/route.ts");
  assert.doesNotMatch(source, /cookies\.delete\(/);
  assert.match(source, /function clearViewerSessionCookie\(/);
  assert.match(source, /response\.cookies\.set\('__Host-pulse_viewer_session', '',[\s\S]*secure:\s*true[\s\S]*path:\s*'\/'[\s\S]*maxAge:\s*0/);
});

test("public profile page gates inactivity session pings on connected state and allows dismissing expired overlay", () => {
  const source = read("app/p/[slug]/page.tsx");
  assert.match(source, /if \(!connected \|\| sessionExpired\) return;/);
  assert.match(source, /Continue to public profile/);
  assert.match(source, /onDismiss=\{\(\) => setSessionExpired\(false\)\}/);
});
