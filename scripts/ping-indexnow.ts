import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { SEO_CONFIG } from "../src/lib/calculator.js";
import { assertHttpsUrl } from "../src/lib/security.js";

export const INDEXNOW_KEY = "c8a4f29e17b046d3a951e82c7f304b6d";
export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/IndexNow";
const MAX_URLS_PER_BATCH = 10_000;

export interface IndexNowPayload {
  host: string;
  key: string;
  keyLocation: string;
  urlList: string[];
}

export function extractUrlsFromSitemapXml(xml: string): string[] {
  const urls: string[] = [];
  const seen = new Set<string>();
  const locRegex = /<loc>([^<]+)<\/loc>/g;
  let match: RegExpExecArray | null = locRegex.exec(xml);

  while (match !== null) {
    const rawUrl = match[1]?.trim();
    if (rawUrl) {
      const validated = assertHttpsUrl(rawUrl);
      if (!seen.has(validated)) {
        seen.add(validated);
        urls.push(validated);
      }
    }
    match = locRegex.exec(xml);
  }

  return urls;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function waitForLiveKeyFile(
  keyLocation: string,
  expectedKey: string,
  maxAttempts: number
): Promise<boolean> {
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(`${keyLocation}?t=${Date.now()}`, {
        headers: { "Cache-Control": "no-cache" },
      });
      if (res.ok) {
        const body = (await res.text()).trim();
        if (body === expectedKey) {
          console.log(
            `  ✔ Live IndexNow key verified at ${keyLocation} (attempt ${attempt}/${maxAttempts})`
          );
          return true;
        }
      }
    } catch {
      // Transient network error while waiting for edge deployment
    }
    if (attempt < maxAttempts) {
      console.log(
        `  ⏳ Waiting for Cloudflare deploy of ${keyLocation} (attempt ${attempt}/${maxAttempts})...`
      );
      await sleep(5_000);
    }
  }
  return false;
}

async function main(): Promise<void> {
  const args = new Set(process.argv.slice(2));
  const isDryRun = args.has("--dry-run");
  const shouldWaitForKey = args.has("--wait-for-key");

  const sitemapPath = resolve(process.cwd(), "dist/sitemap-0.xml");
  if (!existsSync(sitemapPath)) {
    throw new Error(
      `Missing ${sitemapPath}. Run "npm run build" before submitting to IndexNow.`
    );
  }

  const xml = readFileSync(sitemapPath, "utf8");
  const allUrls = extractUrlsFromSitemapXml(xml);
  if (allUrls.length === 0) {
    throw new Error("No <loc> URLs found inside dist/sitemap-0.xml.");
  }

  const siteOrigin = (
    process.env["PUBLIC_SITE_URL"] ?? SEO_CONFIG.site_url
  ).replace(/\/$/, "");
  const parsedSite = new URL(assertHttpsUrl(siteOrigin));
  const keyLocation = `${parsedSite.origin}/${INDEXNOW_KEY}.txt`;

  const urlList = allUrls
    .filter((u) => {
      try {
        return new URL(u).host === parsedSite.host;
      } catch {
        return false;
      }
    })
    .slice(0, MAX_URLS_PER_BATCH);

  const payload: IndexNowPayload = {
    host: parsedSite.host,
    key: INDEXNOW_KEY,
    keyLocation,
    urlList,
  };

  console.log(
    `🚀 IndexNow Submission Prepared: ${payload.urlList.length} canonical URLs for host ${payload.host}`
  );

  if (isDryRun) {
    console.log(
      `  ✔ Dry-run OK (keyLocation: ${payload.keyLocation}, sample URL: ${payload.urlList[0] ?? "none"})`
    );
    return;
  }

  const maxAttempts = shouldWaitForKey ? 18 : 1;
  const keyLive = await waitForLiveKeyFile(
    keyLocation,
    INDEXNOW_KEY,
    maxAttempts
  );
  if (!keyLive) {
    throw new Error(
      `IndexNow key file is not yet reachable at ${keyLocation}. Wait for Cloudflare deployment to finish and re-run.`
    );
  }

  const endpoints = [
    INDEXNOW_ENDPOINT,
    "https://yandex.com/indexnow",
  ];

  for (const endpoint of endpoints) {
    for (let postAttempt = 1; postAttempt <= 3; postAttempt++) {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "User-Agent": `can-i-run-llm-indexnow/1.0 (+${parsedSite.origin})`,
        },
        body: JSON.stringify(payload),
      });

      const responseText = (await response.text()).trim();
      if (response.status === 200 || response.status === 202) {
        console.log(
          `✅ IndexNow (${endpoint}) accepted all ${payload.urlList.length} URLs! (HTTP ${response.status}${responseText ? `: ${responseText}` : ""})`
        );
        return;
      }

      if (
        response.status === 403 &&
        responseText.includes("SiteVerificationNotCompleted") &&
        postAttempt < 3
      ) {
        console.log(
          `  ⏳ IndexNow (${endpoint}) verifying domain ownership (attempt ${postAttempt}/3), retrying in 6s...`
        );
        await sleep(6_000);
        continue;
      }

      console.warn(
        `  ⚠️ IndexNow (${endpoint}) returned HTTP ${response.status}: ${responseText || response.statusText}`
      );
      break;
    }
  }

  throw new Error("All IndexNow consortium endpoints failed verification.");
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  console.error(`❌ IndexNow error: ${message}`);
  process.exit(1);
});
