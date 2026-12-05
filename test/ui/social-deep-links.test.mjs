import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL("../../" + path, import.meta.url), "utf8");

function loadResolveDeepLink() {
  const source = read("app/p/[slug]/page.tsx");
  const match = source.match(/const resolveDeepLink = \(([\s\S]*?)\r?\n\};/);
  assert.ok(match, "resolveDeepLink helper should exist in app/p/[slug]/page.tsx");
  const fnSource = `const resolveDeepLink = (${match[1]}\n}; return resolveDeepLink;`
    .replace(/urlStr:\s*string/g, "urlStr")
    .replace(/let parsed:\s*URL;/g, "let parsed;");
  return new Function(fnSource)();
}

test("public profile uses HTTPS Universal Links instead of deprecated custom schemes", () => {
  const source = read("app/p/[slug]/page.tsx");

  assert.doesNotMatch(source, /fb:\/\/facewebmodal/);
  assert.doesNotMatch(source, /instagram:\/\/user\?username=/);
  assert.doesNotMatch(source, /linkedin:\/\/profile\//);
  assert.doesNotMatch(source, /twitter:\/\/user\?screen_name=/);
  assert.doesNotMatch(source, /whatsapp:\/\/send\?phone=/);

  const resolveDeepLink = loadResolveDeepLink();
  assert.equal(
    resolveDeepLink("https://www.instagram.com/rekdiiii?hvrq=Y2x6dHh4bHRreWpt"),
    "https://www.instagram.com/rekdiiii/"
  );
  assert.equal(
    resolveDeepLink("https://www.facebook.com/profile.php?id=100091618767684&fbclid=IwAR123"),
    "https://www.facebook.com/profile.php?id=100091618767684"
  );
  assert.equal(
    resolveDeepLink("https://cedirekofilms.github.io/Cedireko-Films/?fbclid=abc"),
    "https://cedirekofilms.github.io/Cedireko-Films/"
  );
  assert.equal(
    resolveDeepLink("https://wa.me/639123456789"),
    "https://wa.me/639123456789"
  );
  assert.equal(resolveDeepLink("javascript:alert(1)"), "#");
});

test("renderPlatformIcon matches github.com or explicit github title rather than .github.io sites", () => {
  const source = read("app/p/[slug]/page.tsx");
  assert.doesNotMatch(source, /if \(c\.includes\('github'\)\)/);
  assert.match(source, /titleLower\.includes\('github'\) \|\| urlLower\.includes\('github\.com'\)/);
  assert.match(source, /titleLower\.includes\('website'\)/);
});

test("Safari tap handoff and profile load avoid cookie commit and router.replace races", () => {
  const tapSource = read("app/t/[code]/route.ts");
  assert.match(tapSource, /<noscript><meta http-equiv="refresh" content="0;url=\$\{targetPath\}"\/><\/noscript>/);
  assert.match(tapSource, /setTimeout\(function\(\)\{window\.location\.replace\(/);

  const profileSource = read("app/p/[slug]/page.tsx");
  assert.match(profileSource, /credentials:\s*'same-origin'/);
  assert.match(profileSource, /setTimeout\(resolve,\s*150\)/);
  assert.match(profileSource, /window\.history\.replaceState\(null,\s*'',\s*`\/p\/\$\{slug\}`\)/);
  assert.doesNotMatch(profileSource, /router\.replace\(/);
});
