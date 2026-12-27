import type { APIRoute } from "astro";
import { MODELS_CATALOG, TOP_CROSS_PAGES } from "../lib/catalog.js";
import { buildCrossPairSlug } from "../lib/commands.js";

function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export const GET: APIRoute = ({ site }) => {
  const origin = (
    site?.toString() ?? "https://can-i-run-llm.jybzer.workers.dev"
  ).replace(/\/$/, "");
  const nowRfc = new Date().toUTCString();
  const itemsXml: string[] = [];

  itemsXml.push(
    [
      "    <item>",
      "      <title>Best GPUs for Local LLMs (12GB–32GB VRAM Benchmark Guide)</title>",
      `      <link>${escapeXml(`${origin}/guides/best-gpu-for-local-llm`)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(`${origin}/guides/best-gpu-for-local-llm`)}</guid>`,
      `      <pubDate>${nowRfc}</pubDate>`,
      "      <description>Deterministic VRAM, memory bandwidth (GB/s), and price/tok/s guide for running Ollama &amp; llama.cpp locally.</description>",
      "    </item>",
      "    <item>",
      "      <title>Apple Silicon Mac M4 / M3 Unified Memory Guide for Local AI</title>",
      `      <link>${escapeXml(`${origin}/guides/apple-silicon-mac-llm-guide`)}</link>`,
      `      <guid isPermaLink="true">${escapeXml(`${origin}/guides/apple-silicon-mac-llm-guide`)}</guid>`,
      `      <pubDate>${nowRfc}</pubDate>`,
      "      <description>Real macOS Metal wired-memory limits and token generation speed benchmarks across Mac mini, MacBook Pro, and Mac Studio.</description>",
      "    </item>",
    ].join("\n")
  );

  for (const m of MODELS_CATALOG.slice(0, 18)) {
    const url = `${origin}/models/${m.slug}`;
    itemsXml.push(
      [
        "    <item>",
        `      <title>${escapeXml(`${m.name} (${m.creator}) — Local VRAM, Quantization & GPU Requirements`)}</title>`,
        `      <link>${escapeXml(url)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
        `      <pubDate>${nowRfc}</pubDate>`,
        `      <description>${escapeXml(`Exact GGUF Q4_K_M / Q8_0 / FP16 VRAM footprint, KV-cache sizing, and Ollama commands for ${m.hf_repo_id}.`)}</description>`,
        "    </item>",
      ].join("\n")
    );
  }

  for (const pair of TOP_CROSS_PAGES.slice(0, 20)) {
    const slug = buildCrossPairSlug(pair.model.slug, pair.hardware.slug);
    const url = `${origin}/run/${slug}`;
    itemsXml.push(
      [
        "    <item>",
        `      <title>${escapeXml(`Can ${pair.hardware.name} Run ${pair.model.name}? VRAM & Speed Benchmark`)}</title>`,
        `      <link>${escapeXml(url)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
        `      <pubDate>${nowRfc}</pubDate>`,
        `      <description>${escapeXml(`Deterministic memory fit, best GGUF quantization, and estimated tokens/sec for ${pair.model.name} on ${pair.hardware.name} (${pair.hardware.vram_gb} GB).`)}</description>`,
        "    </item>",
      ].join("\n")
    );
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    "    <title>Can I Run This LLM? — Local AI VRAM &amp; Hardware Benchmarks</title>",
    `    <link>${escapeXml(origin)}/</link>`,
    "    <description>Daily synced Hugging Face open-weights LLM VRAM requirements, Apple Silicon &amp; GPU compatibility benchmarks.</description>",
    "    <language>en</language>",
    `    <lastBuildDate>${nowRfc}</lastBuildDate>`,
    `    <atom:link href="${escapeXml(origin)}/rss.xml" rel="self" type="application/rss+xml" />`,
    '    <atom:link href="https://pubsubhubbub.appspot.com/" rel="hub" />',
    ...itemsXml,
    "  </channel>",
    "</rss>",
    "",
  ].join("\n");

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
    },
  });
};
