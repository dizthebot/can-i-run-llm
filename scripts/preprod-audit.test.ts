import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  assertHttpsUrl,
  isValidHfRepoId,
  safeJsonForHtmlScript,
} from "../src/lib/security.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const rootDir = resolve(__dirname, "..");

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✔ ${name}`);
}

function collectFiles(dir: string, extFilter?: string): string[] {
  const results: string[] = [];
  if (!existsSync(dir)) return results;
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      results.push(...collectFiles(full, extFilter));
    } else if (!extFilter || full.endsWith(extFilter)) {
      results.push(full);
    }
  }
  return results;
}

console.log("\n🛡️  Running Pre-Production Security, XSS & Broken-Link Audit...\n");

test("1. safeJsonForHtmlScript neutralizes </script> and <!-- XSS breakouts while preserving valid JSON", () => {
  const malicious = {
    name: "</script><script>alert('xss')</script>",
    comment: "<!-- injection --> & more",
  };
  const serialized = safeJsonForHtmlScript(malicious);

  assert.equal(serialized.includes("</script>"), false);
  assert.equal(serialized.includes("<!--"), false);

  const reparsed = JSON.parse(serialized) as typeof malicious;
  assert.equal(reparsed.name, malicious.name);
  assert.equal(reparsed.comment, malicious.comment);
});

test("2. isValidHfRepoId blocks path traversal, shell metacharacters, and malformed repo IDs", () => {
  assert.equal(isValidHfRepoId("Qwen/Qwen3-32B"), true);
  assert.equal(isValidHfRepoId("meta-llama/Llama-3.3-70B-Instruct"), true);

  assert.equal(isValidHfRepoId("../etc/passwd"), false);
  assert.equal(isValidHfRepoId("org/../../secret"), false);
  assert.equal(isValidHfRepoId("org/model;rm -rf /"), false);
  assert.equal(isValidHfRepoId("org/model$(whoami)"), false);
  assert.equal(isValidHfRepoId("org/model`id`"), false);
  assert.equal(isValidHfRepoId("https://evil.com/repo"), false);

  assert.throws(() => assertHttpsUrl("javascript:alert(1)"));
  assert.throws(() => assertHttpsUrl("http://insecure.example.com"));
  assert.equal(
    assertHttpsUrl("https://www.runpod.io/console/deploy?ref=test"),
    "https://www.runpod.io/console/deploy?ref=test"
  );
});

test("3. Source codebase contains zero .innerHTML DOM XSS sinks and zero shell-string execSync calls", () => {
  const sourceFiles = [
    ...collectFiles(resolve(rootDir, "src")),
    ...collectFiles(resolve(rootDir, "cli/src")),
    ...collectFiles(resolve(rootDir, "scripts")),
  ].filter((f) => !f.endsWith("preprod-audit.test.ts"));

  for (const file of sourceFiles) {
    const content = readFileSync(file, "utf-8");
    assert.equal(
      content.includes(".innerHTML"),
      false,
      `Forbidden .innerHTML sink found in ${file}`
    );
    assert.equal(
      /\bexecSync\s*\(/.test(content),
      false,
      `Forbidden shell-spawning execSync() found in ${file} (use execFileSync)`
    );
  }
});

test("4. Cloudflare Pages security _headers (CSP, HSTS, X-Frame-Options, nosniff) are configured", () => {
  const headersFile = resolve(rootDir, "public/_headers");
  assert.ok(existsSync(headersFile), "public/_headers must exist");
  const raw = readFileSync(headersFile, "utf-8");

  assert.ok(raw.includes("Content-Security-Policy:"));
  assert.ok(raw.includes("Strict-Transport-Security:"));
  assert.ok(raw.includes("X-Content-Type-Options: nosniff"));
  assert.ok(raw.includes("X-Frame-Options: DENY"));
  assert.ok(raw.includes("frame-ancestors 'none'"));
});

test("5. Built dist/ (if present) has 0 broken internal links across all 862 static HTML pages and excludes /404 from sitemap", () => {
  const distDir = resolve(rootDir, "dist");
  if (!existsSync(distDir)) {
    return;
  }

  assert.ok(existsSync(resolve(distDir, "_headers")), "dist/_headers missing");
  assert.ok(existsSync(resolve(distDir, "404.html")), "dist/404.html missing");
  assert.ok(
    existsSync(resolve(distDir, "sitemap-index.xml")),
    "dist/sitemap-index.xml missing"
  );

  const sitemap0 = readFileSync(resolve(distDir, "sitemap-0.xml"), "utf-8");
  assert.equal(
    sitemap0.includes("/404"),
    false,
    "/404 must not appear in XML sitemap"
  );

  const htmlFiles = collectFiles(distDir, ".html");
  assert.ok(
    htmlFiles.length >= 862,
    `Expected >= 862 built HTML pages, found ${htmlFiles.length}`
  );

  const hrefRegex = /href="(\/[^"#?]*)/g;
  for (const htmlFile of htmlFiles) {
    const html = readFileSync(htmlFile, "utf-8");
    let match: RegExpExecArray | null;
    while ((match = hrefRegex.exec(html)) !== null) {
      const route = match[1];
      if (!route || route === "/") {
        assert.ok(existsSync(resolve(distDir, "index.html")));
        continue;
      }
      const cleanRel = route.replace(/^\//, "");
      const directFile = resolve(distDir, cleanRel);
      const htmlVariant = resolve(distDir, `${cleanRel}.html`);
      const indexVariant = resolve(distDir, cleanRel, "index.html");
      assert.ok(
        existsSync(directFile) ||
          existsSync(htmlVariant) ||
          existsSync(indexVariant),
        `Broken internal link "${route}" found in ${htmlFile}`
      );
    }
  }
});

console.log(
  `\n✅ All ${passed} pre-production security & link-integrity audits passed!\n`
);
