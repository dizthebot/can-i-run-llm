import type { APIRoute } from "astro";
import {
  HARDWARE_CATALOG,
  MODELS_CATALOG,
  TOP_CROSS_PAGES,
} from "../lib/catalog.js";
import { buildCrossPairSlug } from "../lib/commands.js";

export const GET: APIRoute = ({ site }) => {
  const origin = (
    site?.toString() ?? "https://can-i-run-llm.jybzer.workers.dev"
  ).replace(/\/$/, "");

  const lines: string[] = [
    "# Can I Run This LLM? — Deterministic GPU VRAM, Apple Silicon Memory & Tokens/s Engine",
    "",
    `> Deterministic local AI hardware compatibility calculator derived directly from raw Hugging Face config.json tensors (GQA, MQA, DeepSeek MLA, active MoE experts) across ${MODELS_CATALOG.length} open-weights LLMs and ${HARDWARE_CATALOG.length} GPUs / Apple Silicon Macs / unified APUs. Accounts for macOS iogpu.wired_limit_mb (~72-75%) and CUDA/Metal runtime overhead.`,
    "",
    "## Core Interactive Tools & CLI",
    `- [Interactive Local LLM VRAM & Speed Simulator](${origin}/): 1-click WebGPU hardware detection, exact quantization selector (Q4_K_M to FP16), and tok/s estimator.`,
    "- [Open-Source CLI (`npx can-i-run-this-llm`)](https://www.npmjs.com/package/can-i-run-this-llm): Terminal hardware benchmark.",
    `- [RSS 2.0 LLM Benchmark Feed](${origin}/rss.xml): Daily auto-updated Hugging Face LLM compatibility feed.`,
    "",
    "## Hardware Buying Guides",
    `- [Best GPUs for Local LLMs (12GB to 32GB VRAM Benchmark)](${origin}/guides/best-gpu-for-local-llm)`,
    `- [Apple Silicon Mac M4 / M3 Unified Memory Guide for Local LLMs](${origin}/guides/apple-silicon-mac-llm-guide)`,
    "",
    "## Top Open-Weights LLM Hardware Requirements",
    ...MODELS_CATALOG.slice(0, 20).map(
      (m) => `- [${m.name} (${m.creator} · ${m.hf_repo_id})](${origin}/models/${m.slug})`
    ),
    "",
    "## Most Searched LLM × GPU / Mac Compatibility Benchmarks",
    ...TOP_CROSS_PAGES.slice(0, 20).map((pair) => {
      const slug = buildCrossPairSlug(pair.model.slug, pair.hardware.slug);
      return `- [${pair.model.name} on ${pair.hardware.name}](${origin}/run/${slug})`;
    }),
    "",
    "## Sister Can I ? Hardware Compatibility Calculators",
    "- [Can I ? Hardware Hub](https://can-i.jybzer.workers.dev/): Central portal for all 3 Can I ? hardware compatibility calculators.",
    "- [Can-I-Self-Host](https://can-i-self-host.jybzer.workers.dev/): Quiet Mini-PC & NAS × 39 free self-hosted apps compatibility, electricity cost & Ready-to-Run .ZIP compiler.",
    "- [Can-I-3D-Print](https://can-i-3d-print.jybzer.workers.dev/): 3D Printer × Filament compatibility, Bambu AMS anti-jam checker & OrcaSlicer .JSON preset engine.",
    "",
  ];

  return new Response(lines.join("\n"), {
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
    },
  });
};
