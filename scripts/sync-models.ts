import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type {
  HuggingFaceRawConfig,
  LlmModelSpec,
  ModelArchitecture,
} from "../src/types/index.js";
import {
  computeAllQuantFootprints,
  estimateActiveParametersB,
  parseHfConfigToArchitecture,
} from "../src/lib/calculator.js";
import { isValidHfRepoId } from "../src/lib/security.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const OUTPUT_PATH = resolve(__dirname, "../data/models.json");

const HF_API_BASE = "https://huggingface.co/api/models";
const HF_HUB_BASE = "https://huggingface.co";
const DEFAULT_MAX_MODELS = 60;
const CONCURRENCY_LIMIT = 5;
const REQUEST_TIMEOUT_MS = 15_000;
const MAX_HTTP_RETRIES = 4;

export interface HfSafetensorsInfo {
  parameters?: Record<string, number>;
  total?: number;
}

export interface HfApiModelEntry {
  id: string;
  modelId?: string;
  likes?: number;
  downloads?: number;
  trendingScore?: number;
  private?: boolean;
  gated?: boolean | string;
  pipeline_tag?: string;
  library_name?: string;
  tags?: string[];
  safetensors?: HfSafetensorsInfo;
}

export interface ExtendedHfRawConfig extends HuggingFaceRawConfig {
  vocab_size?: number;
  quantization_config?: {
    quant_method?: string;
    bits?: number;
  };
  text_config?: ExtendedHfRawConfig;
}

interface HttpResult<T> {
  status: number;
  data: T | null;
}

/**
 * Evergreen high-search-volume local LLMs that must always be probed alongside
 * Hugging Face's dynamic trending & top-downloaded feeds.
 */
export const ESSENTIAL_SEED_REPOS: readonly string[] = [
  "meta-llama/Llama-3.3-70B-Instruct",
  "meta-llama/Llama-3.1-8B-Instruct",
  "meta-llama/Llama-3.1-70B-Instruct",
  "meta-llama/Llama-3.2-3B-Instruct",
  "meta-llama/Llama-3.2-1B-Instruct",
  "Qwen/Qwen3-32B",
  "Qwen/Qwen3-14B",
  "Qwen/Qwen3-8B",
  "Qwen/Qwen3-4B",
  "Qwen/Qwen3-30B-A3B",
  "Qwen/Qwen3-235B-A22B",
  "Qwen/Qwen2.5-72B-Instruct",
  "Qwen/Qwen2.5-32B-Instruct",
  "Qwen/Qwen2.5-14B-Instruct",
  "Qwen/Qwen2.5-7B-Instruct",
  "Qwen/Qwen2.5-3B-Instruct",
  "Qwen/Qwen2.5-Coder-32B-Instruct",
  "Qwen/Qwen2.5-Coder-14B-Instruct",
  "Qwen/Qwen2.5-Coder-7B-Instruct",
  "Qwen/QwQ-32B",
  "deepseek-ai/DeepSeek-R1-Distill-Llama-70B",
  "deepseek-ai/DeepSeek-R1-Distill-Qwen-32B",
  "deepseek-ai/DeepSeek-R1-Distill-Qwen-14B",
  "deepseek-ai/DeepSeek-R1-Distill-Qwen-7B",
  "deepseek-ai/DeepSeek-R1-Distill-Llama-8B",
  "deepseek-ai/DeepSeek-V3",
  "google/gemma-3-27b-it",
  "google/gemma-3-12b-it",
  "google/gemma-3-4b-it",
  "google/gemma-2-27b-it",
  "google/gemma-2-9b-it",
  "mistralai/Mistral-Small-24B-Instruct-2501",
  "mistralai/Mistral-Nemo-Instruct-2407",
  "mistralai/Mistral-7B-Instruct-v0.3",
  "mistralai/Mixtral-8x7B-Instruct-v0.1",
  "mistralai/Mixtral-8x22B-Instruct-v0.1",
  "mistralai/Codestral-22B-v0.1",
  "microsoft/phi-4",
  "CohereForAI/c4ai-command-r-08-2024",
] as const;

const KNOWN_OLLAMA_TAGS: Readonly<Record<string, string>> = {
  "meta-llama/llama-3.3-70b-instruct": "llama3.3:70b",
  "meta-llama/llama-3.1-8b-instruct": "llama3.1:8b",
  "meta-llama/llama-3.1-70b-instruct": "llama3.1:70b",
  "meta-llama/llama-3.2-3b-instruct": "llama3.2:3b",
  "meta-llama/llama-3.2-1b-instruct": "llama3.2:1b",
  "qwen/qwen3-32b": "qwen3:32b",
  "qwen/qwen3-14b": "qwen3:14b",
  "qwen/qwen3-8b": "qwen3:8b",
  "qwen/qwen3-4b": "qwen3:4b",
  "qwen/qwen3-30b-a3b": "qwen3:30b-a3b",
  "qwen/qwen3-235b-a22b": "qwen3:235b-a22b",
  "qwen/qwen2.5-72b-instruct": "qwen2.5:72b",
  "qwen/qwen2.5-32b-instruct": "qwen2.5:32b",
  "qwen/qwen2.5-14b-instruct": "qwen2.5:14b",
  "qwen/qwen2.5-7b-instruct": "qwen2.5:7b",
  "qwen/qwen2.5-3b-instruct": "qwen2.5:3b",
  "qwen/qwen2.5-coder-32b-instruct": "qwen2.5-coder:32b",
  "qwen/qwen2.5-coder-14b-instruct": "qwen2.5-coder:14b",
  "qwen/qwen2.5-coder-7b-instruct": "qwen2.5-coder:7b",
  "qwen/qwq-32b": "qwq:32b",
  "deepseek-ai/deepseek-r1-distill-llama-70b": "deepseek-r1:70b",
  "deepseek-ai/deepseek-r1-distill-qwen-32b": "deepseek-r1:32b",
  "deepseek-ai/deepseek-r1-distill-qwen-14b": "deepseek-r1:14b",
  "deepseek-ai/deepseek-r1-distill-qwen-7b": "deepseek-r1:7b",
  "deepseek-ai/deepseek-r1-distill-llama-8b": "deepseek-r1:8b",
  "deepseek-ai/deepseek-v3": "deepseek-v3:671b",
  "google/gemma-3-27b-it": "gemma3:27b",
  "google/gemma-3-12b-it": "gemma3:12b",
  "google/gemma-3-4b-it": "gemma3:4b",
  "google/gemma-2-27b-it": "gemma2:27b",
  "google/gemma-2-9b-it": "gemma2:9b",
  "mistralai/mistral-small-24b-instruct-2501": "mistral-small:24b",
  "mistralai/mistral-nemo-instruct-2407": "mistral-nemo:12b",
  "mistralai/mistral-7b-instruct-v0.3": "mistral:7b",
  "mistralai/mixtral-8x7b-instruct-v0.1": "mixtral:8x7b",
  "mistralai/mixtral-8x22b-instruct-v0.1": "mixtral:8x22b",
  "mistralai/codestral-22b-v0.1": "codestral:22b",
  "microsoft/phi-4": "phi4:14b",
  "cohereforai/c4ai-command-r-08-2024": "command-r:35b",
};

const KNOWN_ACTIVE_PARAMS_OVERRIDES: Readonly<Record<string, number>> = {
  "mistralai/mixtral-8x7b-instruct-v0.1": 12.9,
  "mistralai/mixtral-8x22b-instruct-v0.1": 39.1,
  "deepseek-ai/deepseek-v3": 37.0,
  "deepseek-ai/deepseek-v3.2": 37.0,
  "deepseek-ai/deepseek-r1": 37.0,
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

const MAX_JSON_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB hard cap against malicious config.json DoS

function buildRequestHeaders(targetUrl: string): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent":
      "can-i-run-llm-sync/1.0 (+https://can-i-run-llm.jybzer.workers.dev)",
  };
  let parsed: URL;
  try {
    parsed = new URL(targetUrl);
  } catch {
    throw new Error(`Invalid sync target URL: ${targetUrl}`);
  }
  if (parsed.protocol !== "https:") {
    throw new Error(`Refusing non-HTTPS sync URL: ${targetUrl}`);
  }
  // Never attach HF_TOKEN outside official huggingface.co origin
  const token = process.env["HF_TOKEN"]?.trim();
  if (token && parsed.origin === "https://huggingface.co") {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

function safeParseExternalJson<T>(rawText: string): T {
  return JSON.parse(rawText, (key, value: unknown) => {
    if (key === "__proto__" || key === "constructor" || key === "prototype") {
      return undefined;
    }
    return value;
  }) as T;
}

/**
 * Parses Hugging Face RFC rate-limit header (e.g. `"api";r=0;t=54`) or standard `Retry-After`.
 */
export function parseRateLimitWaitMs(headers: Headers, attempt: number): number {
  const retryAfter = headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(90_000, seconds * 1000 + 500);
    }
  }

  const rateLimit = headers.get("ratelimit");
  if (rateLimit) {
    const resetMatch = /t=(\d+)/.exec(rateLimit);
    if (resetMatch?.[1]) {
      const resetSec = Number(resetMatch[1]);
      if (Number.isFinite(resetSec) && resetSec > 0) {
        return Math.min(90_000, resetSec * 1000 + 500);
      }
    }
  }

  const baseBackoffMs = 1200 * Math.pow(2, attempt);
  const jitterMs = Math.floor(Math.random() * 450);
  return Math.min(30_000, baseBackoffMs + jitterMs);
}

/**
 * Resilient HTTP JSON fetcher with timeout, manual cross-origin redirect token stripping,
 * 2 MB response size cap, prototype-pollution-safe JSON parsing, and HTTP 429 backoff.
 */
export async function fetchJsonWithRetry<T>(url: string): Promise<HttpResult<T>> {
  for (let attempt = 0; attempt <= MAX_HTTP_RETRIES; attempt++) {
    try {
      let currentUrl = url;
      let response: Response | null = null;

      for (let hop = 0; hop < 4; hop++) {
        const hopHeaders = buildRequestHeaders(currentUrl);
        response = await fetch(currentUrl, {
          method: "GET",
          headers: hopHeaders,
          redirect: "manual",
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });

        if (
          response.status >= 300 &&
          response.status < 400 &&
          response.headers.get("location")
        ) {
          const nextUrl = new URL(
            response.headers.get("location")!,
            currentUrl
          );
          if (nextUrl.protocol !== "https:") {
            return { status: 0, data: null };
          }
          currentUrl = nextUrl.toString();
          continue;
        }
        break;
      }

      if (!response) {
        return { status: 0, data: null };
      }

      // Proactively throttle if remaining HF window quota drops below 5 requests
      const rlHeader = response.headers.get("ratelimit");
      if (rlHeader) {
        const remMatch = /r=(\d+)/.exec(rlHeader);
        if (remMatch?.[1] && Number(remMatch[1]) < 5) {
          await sleep(1500);
        }
      }

      if (response.ok) {
        const contentLen = Number(response.headers.get("content-length") ?? "0");
        if (contentLen > MAX_JSON_RESPONSE_BYTES) {
          console.warn(`  ⚠ Skipping oversized JSON (${contentLen} bytes) from ${url}`);
          return { status: 413, data: null };
        }
        const rawText = await response.text();
        if (Buffer.byteLength(rawText, "utf8") > MAX_JSON_RESPONSE_BYTES) {
          console.warn(`  ⚠ Skipping oversized JSON body from ${url}`);
          return { status: 413, data: null };
        }
        const json = safeParseExternalJson<T>(rawText);
        return { status: response.status, data: json };
      }

      if (
        response.status === 401 ||
        response.status === 403 ||
        response.status === 404
      ) {
        return { status: response.status, data: null };
      }

      if (
        (response.status === 429 || response.status >= 500) &&
        attempt < MAX_HTTP_RETRIES
      ) {
        const waitMs = parseRateLimitWaitMs(response.headers, attempt);
        console.warn(
          `  ⚠ HTTP ${response.status} on ${url} — retrying in ${Math.round(waitMs / 100) / 10}s (attempt ${attempt + 1}/${MAX_HTTP_RETRIES})`
        );
        await sleep(waitMs);
        continue;
      }

      return { status: response.status, data: null };
    } catch (error) {
      if (attempt < MAX_HTTP_RETRIES) {
        const waitMs = 1000 * Math.pow(2, attempt) + Math.floor(Math.random() * 300);
        const msg = error instanceof Error ? error.message : String(error);
        console.warn(
          `  ⚠ Network error on ${url} (${msg}) — retrying in ${Math.round(waitMs / 100) / 10}s`
        );
        await sleep(waitMs);
        continue;
      }
      return { status: 0, data: null };
    }
  }

  return { status: 0, data: null };
}

/**
 * Rejects pre-quantized derivative repositories (-GGUF, -AWQ, -GPTQ, -EXL2, -MLX, -bnb-4bit),
 * embedding/reward/guard models, and toy/test repos so only canonical LLMs are indexed.
 */
export function isEligibleCanonicalRepo(entry: HfApiModelEntry): boolean {
  if (entry.private === true) {
    return false;
  }

  const repoId = entry.id.trim();
  if (!isValidHfRepoId(repoId)) {
    return false;
  }
  const lowerId = repoId.toLowerCase();
  const shortName = lowerId.split("/")[1] ?? lowerId;
  const tags = (entry.tags ?? []).map((t) => t.toLowerCase());

  const derivativePatterns = [
    /-gguf\b/,
    /\.gguf\b/,
    /-awq\b/,
    /-gptq\b/,
    /-exl2\b/,
    /-hqq\b/,
    /-mlx\b/,
    /-bnb-/,
    /-4bit\b/,
    /-8bit\b/,
    /-nvfp4\b/,
    /-fp4\b/,
    /-fp8\b/,
    /-bf16\b/,
    /-int4\b/,
    /-int8\b/,
    /-w4a16\b/,
    /-w8a8\b/,
  ];
  if (derivativePatterns.some((rx) => rx.test(shortName))) {
    return false;
  }

  const excludedModelKeywords = [
    "tiny-random",
    "test-",
    "reward",
    "reranker",
    "embed",
    "bge-",
    "whisper",
    " guard",
    "-guard-",
    "llamaguard",
    "llama-guard",
    "shieldgemma",
    "prompt-guard",
    "bert-",
    "roberta-",
    "gpt2",
  ];
  if (excludedModelKeywords.some((kw) => lowerId.includes(kw))) {
    return false;
  }

  if (tags.includes("gguf") && !entry.safetensors?.total) {
    return false;
  }

  return true;
}

/**
 * Converts a Hugging Face repo ID (`Qwen/Qwen2.5-14B-Instruct`) into a clean URL slug
 * (`qwen2-5-14b-instruct`).
 */
export function toModelSlug(repoId: string): string {
  const shortName = repoId.split("/")[1] ?? repoId;
  return shortName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Human-readable display title (`Qwen/Qwen2.5-14B-Instruct` -> `Qwen2.5 14B Instruct`).
 */
export function toDisplayName(repoId: string): string {
  const shortName = repoId.split("/")[1] ?? repoId;
  return shortName.replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim();
}

export function detectModelFamily(repoId: string, modelType: string): string {
  const probe = `${repoId} ${modelType}`.toLowerCase();
  if (probe.includes("llama")) return "Llama";
  if (probe.includes("qwen") || probe.includes("qwq")) return "Qwen";
  if (probe.includes("deepseek")) return "DeepSeek";
  if (probe.includes("gemma")) return "Gemma";
  if (probe.includes("mixtral") || probe.includes("mistral") || probe.includes("codestral") || probe.includes("ministral")) {
    return "Mistral";
  }
  if (probe.includes("phi")) return "Phi";
  if (probe.includes("glm")) return "GLM";
  if (probe.includes("nemotron")) return "Nemotron";
  if (probe.includes("command")) return "Command";
  if (probe.includes("yi-")) return "Yi";
  if (probe.includes("falcon")) return "Falcon";
  if (probe.includes("granite")) return "Granite";
  if (probe.includes("olmo")) return "OLMo";
  if (probe.includes("internlm")) return "InternLM";
  if (probe.includes("smollm")) return "SmolLM";
  return (repoId.split("/")[0] ?? "Transformer").trim();
}

export function extractLicenseFromTags(tags: readonly string[] = []): string {
  for (const tag of tags) {
    if (tag.toLowerCase().startsWith("license:")) {
      return tag.slice("license:".length);
    }
  }
  return "custom";
}

/**
 * Extracts total parameter count in billions (B) using:
 * 1. Exact `safetensors.total` (rejecting sub-byte packed integer tensors)
 * 2. Explicit `<N>x<M>B` MoE or `<N>B` pattern in repository ID
 * 3. Analytical transformer parameter count from `config.json` dimensions
 */
export function resolveTotalParametersB(
  entry: HfApiModelEntry,
  rawConfig: ExtendedHfRawConfig,
  arch: ModelArchitecture
): number | null {
  const cfg = rawConfig.text_config ?? rawConfig;
  const quantMethod = (
    cfg.quantization_config?.quant_method ??
    rawConfig.quantization_config?.quant_method ??
    ""
  ).toLowerCase();

  const isPackedSubByteQuant =
    quantMethod === "bitsandbytes" ||
    quantMethod === "gptq" ||
    quantMethod === "awq" ||
    quantMethod === "mxfp4" ||
    quantMethod === "fp4";

  if (
    !isPackedSubByteQuant &&
    typeof entry.safetensors?.total === "number" &&
    entry.safetensors.total > 100_000_000
  ) {
    return round2(entry.safetensors.total / 1e9);
  }

  const shortName = entry.id.split("/")[1] ?? entry.id;

  // Check MoE NxMB naming (e.g. 8x7B -> ~46.7B, 8x22B -> ~141B due to shared embeddings/attention)
  const moeMatch = /(\d+)\s*x\s*(\d+(?:\.\d+)?)\s*[bB]\b/.exec(shortName);
  if (moeMatch?.[1] && moeMatch?.[2]) {
    const experts = Number(moeMatch[1]);
    const perExpertB = Number(moeMatch[2]);
    if (experts > 1 && perExpertB > 0) {
      return round2(experts * perExpertB * 0.835);
    }
  }

  // Match primary `<N>B` token (ignoring `-A3B` active parameter suffix)
  const cleanedForTotal = shortName.replace(/-[aA]\d+(?:\.\d+)?[bB]\b/g, "");
  const denseMatch = /(?:^|[-_])(\d+(?:\.\d+)?)\s*[bB](?:$|[-_])/.exec(
    cleanedForTotal
  );
  if (denseMatch?.[1]) {
    const parsedB = Number(denseMatch[1]);
    if (parsedB >= 0.4 && parsedB <= 1500) {
      return round2(parsedB);
    }
  }

  // Analytical fallback from transformer dimensions
  const vocabSize = cfg.vocab_size ?? rawConfig.vocab_size ?? 128_256;
  const hidden = arch.hidden_size;
  const layers = arch.num_hidden_layers;
  const intermediate =
    cfg.moe_intermediate_size ??
    cfg.intermediate_size ??
    Math.floor(hidden * 2.7);

  const embeddingParams = vocabSize * hidden * 2;
  const qProjParams = hidden * (arch.num_attention_heads * arch.head_dim);
  const kvProjParams =
    2 * hidden * (arch.num_key_value_heads * arch.head_dim);
  const oProjParams = (arch.num_attention_heads * arch.head_dim) * hidden;
  const attnParamsPerLayer = qProjParams + kvProjParams + oProjParams;

  const expertMultiplier =
    arch.is_moe && arch.num_experts ? arch.num_experts : 1;
  const ffnParamsPerLayer = 3 * hidden * intermediate * expertMultiplier;

  const estimatedTotal =
    (embeddingParams + layers * (attnParamsPerLayer + ffnParamsPerLayer)) / 1e9;

  if (estimatedTotal >= 0.4 && estimatedTotal <= 1500) {
    return round2(estimatedTotal);
  }

  return null;
}

/**
 * Extracts active parameters per token (in billions):
 * - Dense models: equals `totalParametersB`
 * - MoE models: checks explicit `-A<X>B` suffix (e.g. `30B-A3B` -> `3.05B`),
 *   known overrides, or structural `estimateActiveParametersB`.
 */
export function resolveActiveParametersB(
  repoId: string,
  totalParametersB: number,
  arch: ModelArchitecture,
  rawConfig: ExtendedHfRawConfig
): number {
  const lowerId = repoId.toLowerCase();
  const knownOverride = KNOWN_ACTIVE_PARAMS_OVERRIDES[lowerId];
  if (typeof knownOverride === "number") {
    return knownOverride;
  }

  const shortName = repoId.split("/")[1] ?? repoId;
  const activeSuffixMatch = /-[aA](\d+(?:\.\d+)?)[bB]\b/.exec(shortName);
  if (activeSuffixMatch?.[1]) {
    const activeB = Number(activeSuffixMatch[1]);
    if (activeB > 0 && activeB <= totalParametersB) {
      return round2(activeB);
    }
  }

  if (!arch.is_moe) {
    return totalParametersB;
  }

  const cfg = rawConfig.text_config ?? rawConfig;
  const sharedExperts = cfg.n_shared_experts ?? 0;
  return estimateActiveParametersB(totalParametersB, arch, sharedExperts);
}

/**
 * Fetches `config.json` for a Hugging Face repository.
 * When a flagship repository is gated (HTTP 401/403 without HF_TOKEN, e.g. `meta-llama/*` or `google/gemma-*`),
 * automatically probes public ungated community mirrors (`unsloth/*`, `NousResearch/*`) that preserve
 * the identical architectural `config.json`.
 */
async function fetchModelConfigJson(
  repoId: string
): Promise<ExtendedHfRawConfig | null> {
  const primaryUrl = `${HF_HUB_BASE}/${repoId}/resolve/main/config.json`;
  const primaryRes = await fetchJsonWithRetry<ExtendedHfRawConfig>(primaryUrl);
  if (primaryRes.data) {
    return primaryRes.data;
  }

  if (primaryRes.status === 401 || primaryRes.status === 403) {
    const shortName = repoId.split("/")[1];
    if (!shortName) {
      return null;
    }

    const mirrorCandidates = [
      `unsloth/${shortName}`,
      `NousResearch/${shortName}`,
      `unsloth/${shortName}-bnb-4bit`,
    ];

    for (const mirrorRepo of mirrorCandidates) {
      const mirrorUrl = `${HF_HUB_BASE}/${mirrorRepo}/resolve/main/config.json`;
      const mirrorRes = await fetchJsonWithRetry<ExtendedHfRawConfig>(mirrorUrl);
      if (mirrorRes.data) {
        return mirrorRes.data;
      }
    }
  }

  return null;
}

function computePopularityScore(
  entry: HfApiModelEntry,
  isSeedModel: boolean,
  totalParametersB: number
): number {
  const downloads = Math.max(0, entry.downloads ?? 0);
  const likes = Math.max(0, entry.likes ?? 0);
  const trending = Math.max(0, entry.trendingScore ?? 0);

  const downloadScore = Math.log10(downloads + 10) * 140;
  const likeScore = Math.log10(likes + 10) * 190;
  const trendingBoost = Math.min(450, trending * 0.65);
  const seedBoost = isSeedModel ? 320 : 0;

  // Models between 3B and 75B have the highest consumer GPU search intent
  const consumerSizeBoost =
    totalParametersB >= 3 && totalParametersB <= 75 ? 140 : 0;

  return Math.round(
    downloadScore + likeScore + trendingBoost + seedBoost + consumerSizeBoost
  );
}

/**
 * Simple worker-pool helper to bound concurrent HTTP requests.
 */
async function mapWithConcurrency<T, R>(
  items: readonly T[],
  concurrency: number,
  worker: (item: T, index: number) => Promise<R>
): Promise<R[]> {
  const results: R[] = new Array<R>(items.length);
  let cursor = 0;

  async function next(): Promise<void> {
    while (cursor < items.length) {
      const currentIndex = cursor;
      cursor += 1;
      const item = items[currentIndex];
      if (item !== undefined) {
        results[currentIndex] = await worker(item, currentIndex);
      }
    }
  }

  const runners = Array.from(
    { length: Math.min(concurrency, items.length) },
    () => next()
  );
  await Promise.all(runners);
  return results;
}

async function discoverCandidateEntries(): Promise<{
  candidates: HfApiModelEntry[];
  seedSet: Set<string>;
}> {
  const expandParams =
    "expand%5B%5D=safetensors&expand%5B%5D=downloads&expand%5B%5D=likes&expand%5B%5D=tags&expand%5B%5D=trendingScore";

  const trendingUrl = `${HF_API_BASE}?filter=text-generation&sort=trendingScore&direction=-1&limit=75&${expandParams}`;
  const downloadsUrl = `${HF_API_BASE}?filter=text-generation&sort=downloads&direction=-1&limit=75&${expandParams}`;

  console.log("📡 Fetching Hugging Face trending & top-downloaded feeds...");
  const [trendingRes, downloadsRes] = await Promise.all([
    fetchJsonWithRetry<HfApiModelEntry[]>(trendingUrl),
    fetchJsonWithRetry<HfApiModelEntry[]>(downloadsUrl),
  ]);

  const byRepoLower = new Map<string, HfApiModelEntry>();
  const seedSet = new Set<string>(
    ESSENTIAL_SEED_REPOS.map((id) => id.toLowerCase())
  );

  for (const list of [trendingRes.data ?? [], downloadsRes.data ?? []]) {
    for (const item of list) {
      if (item?.id && isEligibleCanonicalRepo(item)) {
        byRepoLower.set(item.id.toLowerCase(), item);
      }
    }
  }

  const missingSeeds = ESSENTIAL_SEED_REPOS.filter(
    (seedId) => !byRepoLower.has(seedId.toLowerCase())
  );

  console.log(
    `🔎 Probing ${missingSeeds.length} evergreen flagship models on Hugging Face API...`
  );

  const seedEntries = await mapWithConcurrency(
    missingSeeds,
    CONCURRENCY_LIMIT,
    async (seedRepo) => {
      const url = `${HF_API_BASE}/${seedRepo}?${expandParams}`;
      const res = await fetchJsonWithRetry<HfApiModelEntry>(url);
      return res.data;
    }
  );

  for (const entry of seedEntries) {
    if (entry?.id && isEligibleCanonicalRepo(entry)) {
      byRepoLower.set(entry.id.toLowerCase(), entry);
    }
  }

  return {
    candidates: Array.from(byRepoLower.values()),
    seedSet,
  };
}

export interface SyncOptions {
  maxModels?: number;
  dryRun?: boolean;
}

export async function syncHuggingFaceModels(
  options: SyncOptions = {}
): Promise<LlmModelSpec[]> {
  const maxModels = options.maxModels ?? DEFAULT_MAX_MODELS;
  const dryRun = options.dryRun ?? false;

  const { candidates, seedSet } = await discoverCandidateEntries();
  console.log(
    `⚙️  Evaluating config.json & architectures for ${candidates.length} candidate repositories...`
  );

  const hydrated = await mapWithConcurrency(
    candidates,
    CONCURRENCY_LIMIT,
    async (entry): Promise<LlmModelSpec | null> => {
      const rawConfig = await fetchModelConfigJson(entry.id);
      if (!rawConfig) {
        return null;
      }

      const cfgCheck = rawConfig.text_config ?? rawConfig;
      const quantMethod = (
        cfgCheck.quantization_config?.quant_method ??
        rawConfig.quantization_config?.quant_method ??
        ""
      ).toLowerCase();

      // Skip pre-quantized 4-bit/GPTQ/AWQ checkpoints masquerading without suffix
      if (
        quantMethod === "bitsandbytes" ||
        quantMethod === "gptq" ||
        quantMethod === "awq"
      ) {
        return null;
      }

      // Require explicit structural layers & hidden_size to guarantee accurate KV cache math
      const hasLayers =
        typeof cfgCheck.num_hidden_layers === "number" ||
        typeof cfgCheck.n_layer === "number" ||
        typeof cfgCheck.num_layers === "number";
      const hasHidden =
        typeof cfgCheck.hidden_size === "number" ||
        typeof cfgCheck.n_embd === "number" ||
        typeof cfgCheck.d_model === "number";

      if (!hasLayers || !hasHidden) {
        return null;
      }

      const architecture = parseHfConfigToArchitecture(rawConfig);
      const totalParamsB = resolveTotalParametersB(
        entry,
        rawConfig,
        architecture
      );

      if (
        totalParamsB === null ||
        totalParamsB < 0.5 ||
        totalParamsB > 1000
      ) {
        return null;
      }

      const activeParamsB = resolveActiveParametersB(
        entry.id,
        totalParamsB,
        architecture,
        rawConfig
      );

      const lowerRepoId = entry.id.toLowerCase();
      const shortName = entry.id.split("/")[1] ?? entry.id;
      const isSeed = seedSet.has(lowerRepoId);

      const defaultContextLength = Math.min(
        32768,
        Math.max(4096, architecture.max_position_embeddings)
      );

      const popularityScore = computePopularityScore(
        entry,
        isSeed,
        totalParamsB
      );

      const modelSpec: LlmModelSpec = {
        slug: toModelSlug(entry.id),
        hf_repo_id: entry.id,
        name: toDisplayName(entry.id),
        family: detectModelFamily(entry.id, architecture.model_type),
        creator: entry.id.split("/")[0] ?? "Community",
        license: extractLicenseFromTags(entry.tags),
        total_parameters_b: totalParamsB,
        active_parameters_b: activeParamsB,
        default_context_length: defaultContextLength,
        gguf_repo_id: `bartowski/${shortName}-GGUF`,
        downloads_30d: entry.downloads ?? 0,
        likes: entry.likes ?? 0,
        popularity_score: popularityScore,
        architecture,
        quant_footprints: computeAllQuantFootprints(totalParamsB),
        updated_at: new Date().toISOString(),
      };

      const knownOllama = KNOWN_OLLAMA_TAGS[lowerRepoId];
      if (knownOllama) {
        modelSpec.ollama_model = knownOllama;
      }

      return modelSpec;
    }
  );

  // Deduplicate by slug (keeping highest popularity_score on collision)
  const dedupedBySlug = new Map<string, LlmModelSpec>();
  for (const item of hydrated) {
    if (!item) continue;
    const existing = dedupedBySlug.get(item.slug);
    if (!existing || item.popularity_score > existing.popularity_score) {
      dedupedBySlug.set(item.slug, item);
    }
  }

  const sortedModels = Array.from(dedupedBySlug.values())
    .sort((a, b) => b.popularity_score - a.popularity_score)
    .slice(0, maxModels);

  const minSafeCatalogCount = Math.min(maxModels, 25);
  if (sortedModels.length === 0 || (!dryRun && sortedModels.length < minSafeCatalogCount)) {
    throw new Error(
      `Hugging Face sync returned only ${sortedModels.length} valid models (minimum required: ${minSafeCatalogCount}) — aborting write to protect existing data/models.json.`
    );
  }

  if (!dryRun) {
    mkdirSync(dirname(OUTPUT_PATH), { recursive: true });
    writeFileSync(
      OUTPUT_PATH,
      `${JSON.stringify(sortedModels, null, 2)}\n`,
      "utf-8"
    );
    console.log(
      `\n✅ Synced ${sortedModels.length} LLM specifications into ${OUTPUT_PATH}`
    );
  } else {
    console.log(
      `\n🧪 Dry run complete: ${sortedModels.length} LLM specifications validated (no file written).`
    );
  }

  const moeCount = sortedModels.filter((m) => m.architecture.is_moe).length;
  const gqaCount = sortedModels.filter(
    (m) => m.architecture.attention_type === "gqa"
  ).length;
  const mlaCount = sortedModels.filter(
    (m) => m.architecture.attention_type === "mla"
  ).length;
  console.log(
    `📊 Breakdown: ${sortedModels.length} total | ${gqaCount} GQA | ${mlaCount} MLA | ${moeCount} MoE`
  );

  return sortedModels;
}

function parseCliArgs(argv: readonly string[]): SyncOptions {
  const opts: SyncOptions = {};
  const envMax = process.env["SYNC_MAX_MODELS"];
  if (envMax && Number.isFinite(Number(envMax)) && Number(envMax) > 0) {
    opts.maxModels = Math.floor(Number(envMax));
  }

  for (const arg of argv) {
    if (arg === "--dry-run") {
      opts.dryRun = true;
    } else if (arg.startsWith("--limit=")) {
      const val = Number(arg.slice("--limit=".length));
      if (Number.isFinite(val) && val > 0) {
        opts.maxModels = Math.floor(val);
      }
    }
  }
  return opts;
}

// Execute only when invoked directly via `tsx scripts/sync-models.ts`
const isDirectExecution =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(__filename);

if (isDirectExecution) {
  const cliOptions = parseCliArgs(process.argv.slice(2));
  syncHuggingFaceModels(cliOptions).catch((err: unknown) => {
    console.error("❌ Fatal error in sync-models:", err);
    process.exit(1);
  });
}
