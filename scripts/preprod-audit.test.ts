import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import {
  assertHttpsUrl,
  isValidHfRepoId,
  safeJsonForHtmlScript,
} from "../src/lib/security.js";
import {
  sanitizeContactEmail,
  sanitizeHttpsUrl,
} from "../src/lib/monetization-levers.js";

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

console.log("\n🛡️  Running Pre-Production Security, XSS, Compliance & Broken-Link Audit...\n");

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

test("2. URL, HF Repo & Email validators block path traversal, shell metacharacters, credentials, and mailto injection", () => {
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

  // Credential-bearing URL & control-char rejection
  assert.equal(
    sanitizeHttpsUrl("https://admin:secret@phishing.example.com/buy"),
    null
  );
  assert.equal(
    sanitizeHttpsUrl("https://example.com/\njavascript:alert(1)"),
    null
  );

  // Mailto header / URI injection protection
  assert.equal(
    sanitizeContactEmail("attacker@example.com?subject=hack&body=xss"),
    "canirunllm@duck.com"
  );
  assert.equal(
    sanitizeContactEmail("attacker@example.com\r\nBcc:victim@example.com"),
    "canirunllm@duck.com"
  );
  assert.equal(
    sanitizeContactEmail("contact@canirunllm.fr"),
    "contact@canirunllm.fr"
  );
});

test("3. Source codebase contains zero .innerHTML / document.write DOM XSS sinks and zero shell-string execSync calls", () => {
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
      content.includes("insertAdjacentHTML"),
      false,
      `Forbidden insertAdjacentHTML sink found in ${file}`
    );
    assert.equal(
      /\bdocument\.write\s*\(/.test(content),
      false,
      `Forbidden document.write() sink found in ${file}`
    );
    assert.equal(
      /\bexecSync\s*\(/.test(content),
      false,
      `Forbidden shell-spawning execSync() found in ${file} (use execFileSync)`
    );
  }
});

test("4. Cloudflare security _headers enforce CSP, HSTS, COOP, X-Frame-Options, and nosniff", () => {
  const headersFile = resolve(rootDir, "public/_headers");
  assert.ok(existsSync(headersFile), "public/_headers must exist");
  const raw = readFileSync(headersFile, "utf-8");

  assert.ok(raw.includes("Content-Security-Policy:"));
  assert.ok(raw.includes("Strict-Transport-Security:"));
  assert.ok(raw.includes("Cross-Origin-Opener-Policy: same-origin"));
  assert.ok(raw.includes("Cross-Origin-Resource-Policy: same-origin"));
  assert.ok(raw.includes("X-Permitted-Cross-Domain-Policies: none"));
  assert.ok(raw.includes("X-Content-Type-Options: nosniff"));
  assert.ok(raw.includes("X-Frame-Options: DENY"));
  assert.ok(raw.includes("frame-ancestors 'none'"));

  const secTxt = resolve(rootDir, "public/.well-known/security.txt");
  assert.ok(existsSync(secTxt), "public/.well-known/security.txt must exist");
  assert.ok(readFileSync(secTxt, "utf-8").includes("Expires:"));

  const workflows = collectFiles(resolve(rootDir, ".github/workflows"), ".yml");
  for (const wf of workflows) {
    const yaml = readFileSync(wf, "utf-8");
    assert.ok(yaml.includes("permissions:"), `Missing permissions block in ${wf}`);
    assert.ok(
      yaml.includes("npm ci --ignore-scripts"),
      `Workflow ${wf} must enforce npm ci --ignore-scripts`
    );
    for (const line of yaml.split("\n")) {
      const m = /^\s*-?\s*uses:\s*([^\s#]+)/.exec(line);
      if (m) {
        assert.ok(
          /@[0-9a-f]{40}$/.test(m[1] ?? ""),
          `Unpinned GitHub Action "${m[1]}" in ${wf}`
        );
      }
    }
  }
});

test("5. Public & dist static directories never leak paid .zip/.bat/.command digital product assets", () => {
  const publicFiles = collectFiles(resolve(rootDir, "public"));
  for (const f of publicFiles) {
    assert.equal(
      /\.(zip|bat|command)$/i.test(f),
      false,
      `Paid product asset must never reside in public/: ${f}`
    );
  }

  const distDir = resolve(rootDir, "dist");
  if (existsSync(distDir)) {
    const distFiles = collectFiles(distDir);
    for (const f of distFiles) {
      assert.equal(
        /\.(zip|bat|command)$/i.test(f),
        false,
        `Paid product asset leaked into dist/: ${f}`
      );
    }
  }
});

test("6. Built dist/ has 0 broken internal links, 0 unsafe target=_blank, includes /legal, and excludes /404 from sitemap", () => {
  const distDir = resolve(rootDir, "dist");
  if (!existsSync(distDir)) {
    return;
  }

  assert.ok(existsSync(resolve(distDir, "_headers")), "dist/_headers missing");
  assert.ok(existsSync(resolve(distDir, "404.html")), "dist/404.html missing");
  assert.ok(
    existsSync(resolve(distDir, "legal.html")) ||
      existsSync(resolve(distDir, "legal/index.html")),
    "dist/legal page missing (LCEN/GDPR compliance required)"
  );
  assert.ok(
    existsSync(resolve(distDir, "download-pack.html")) ||
      existsSync(resolve(distDir, "download-pack/index.html")),
    "dist/download-pack post-checkout delivery page missing"
  );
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
  assert.equal(
    sitemap0.includes("/download-pack"),
    false,
    "/download-pack must never appear in XML sitemap"
  );

  const htmlFiles = collectFiles(distDir, ".html");
  assert.ok(
    htmlFiles.length >= 864,
    `Expected >= 864 built HTML pages, found ${htmlFiles.length}`
  );

  const hrefRegex = /href="(\/[^"#?]*)/g;
  const blankAnchorRegex = /<a\b[^>]*\btarget="_blank"[^>]*>/gi;

  for (const htmlFile of htmlFiles) {
    const html = readFileSync(htmlFile, "utf-8");

    // Verify every target="_blank" has rel="...noopener..." (tabnabbing protection)
    let blankMatch: RegExpExecArray | null;
    while ((blankMatch = blankAnchorRegex.exec(html)) !== null) {
      const tag = blankMatch[0];
      assert.ok(
        /\brel="[^"]*\bnoopener\b[^"]*"/i.test(tag),
        `Unsafe target="_blank" without rel="noopener" in ${htmlFile}: ${tag}`
      );
    }

    // Verify every internal route exists in dist/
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
  `\n✅ All ${passed} pre-production security, compliance & link-integrity audits passed!\n`
);
