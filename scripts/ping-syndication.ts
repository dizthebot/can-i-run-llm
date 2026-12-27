import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertHttpsUrl } from "../src/lib/security.js";

const DEFAULT_SITE_URL = "https://can-i-run-llm.jybzer.workers.dev";
const WEBSUB_HUB_URL = "https://pubsubhubbub.appspot.com/";

async function pingWebSub(feedUrl: string): Promise<void> {
  const body = new URLSearchParams({
    "hub.mode": "publish",
    "hub.url": feedUrl,
  });

  const res = await fetch(WEBSUB_HUB_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      "User-Agent": "can-i-run-llm-websub/1.0",
    },
    body: body.toString(),
  });

  if (res.status === 204 || res.status === 200 || res.status === 202) {
    console.log(`✅ WebSub real-time hub notified for ${feedUrl} (HTTP ${res.status})`);
  } else {
    console.warn(`⚠️ WebSub hub returned HTTP ${res.status}`);
  }
}

async function maybeBroadcastBluesky(siteOrigin: string): Promise<void> {
  const identifier = process.env["BLUESKY_HANDLE"]?.trim();
  const password = process.env["BLUESKY_APP_PASSWORD"]?.trim();
  if (!identifier || !password) {
    console.log("ℹ️ Optional BLUESKY_HANDLE not set — skipping Bluesky AT-Protocol broadcast.");
    return;
  }

  const sessionRes = await fetch(
    "https://bsky.social/xrpc/com.atproto.server.createSession",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier, password }),
    }
  );
  if (!sessionRes.ok) return;

  const session = (await sessionRes.json()) as {
    accessJwt?: string;
    did?: string;
  };
  if (!session.accessJwt || !session.did) return;

  const link = `${siteOrigin}/`;
  const prefix =
    "Daily Hugging Face open-weights LLM VRAM, Apple Silicon unified memory & tokens/sec compatibility matrix updated: ";
  const text = `${prefix}${link}`;
  const byteStart = Buffer.byteLength(prefix, "utf8");
  const byteEnd = byteStart + Buffer.byteLength(link, "utf8");

  const postRes = await fetch(
    "https://bsky.social/xrpc/com.atproto.repo.createRecord",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${session.accessJwt}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        repo: session.did,
        collection: "app.bsky.feed.post",
        record: {
          $type: "app.bsky.feed.post",
          text,
          createdAt: new Date().toISOString(),
          facets: [
            {
              index: { byteStart, byteEnd },
              features: [{ $type: "app.bsky.richtext.facet#link", uri: link }],
            },
          ],
        },
      }),
    }
  );

  if (postRes.ok) {
    console.log("✅ Automated update published to Bluesky!");
  }
}

async function main(): Promise<void> {
  const isDryRun = process.argv.includes("--dry-run");
  const siteOrigin = assertHttpsUrl(
    (process.env["PUBLIC_SITE_URL"] ?? DEFAULT_SITE_URL).replace(/\/$/, "")
  ).replace(/\/$/, "");
  const feedUrl = `${siteOrigin}/rss.xml`;

  if (isDryRun) {
    console.log(`✔ Syndication dry-run OK (feed: ${feedUrl})`);
    return;
  }

  await pingWebSub(feedUrl);
  await maybeBroadcastBluesky(siteOrigin);
}

const isDirect =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirect) {
  main().catch((err: unknown) => {
    console.error(
      `❌ Syndication error: ${err instanceof Error ? err.message : String(err)}`
    );
    process.exit(1);
  });
}
