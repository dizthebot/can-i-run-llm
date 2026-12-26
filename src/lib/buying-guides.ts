import type {
  CompatibilityResult,
  HardwareSpec,
  LlmModelSpec,
} from "../types/index.js";
import { SEO_CONFIG, evaluateCompatibility } from "./calculator.js";
import {
  type PartnerIds,
  DEFAULT_PARTNER_IDS,
  buildAmazonAffiliateUrl,
  buildRunpodAffiliateUrl,
} from "./commands.js";

export interface GuideBenchmarkModels {
  model8b: LlmModelSpec;
  model14b: LlmModelSpec;
  model32b: LlmModelSpec;
  modelMoe30b: LlmModelSpec;
  model70b: LlmModelSpec;
}

export interface HardwareGuideRow {
  hardware: HardwareSpec;
  usableVramGb: number;
  tunedVramGb: number;
  compatibleCount: number;
  totalCatalogModels: number;
  eval8b: CompatibilityResult;
  eval14b: CompatibilityResult;
  eval32b: CompatibilityResult;
  evalMoe30b: CompatibilityResult;
  eval70b: CompatibilityResult;
  tokPer100Usd8b: number;
  amazonUrl: string;
  simulateHref: string;
}

function pickModel(
  models: readonly LlmModelSpec[],
  preferredSlugs: readonly string[],
  predicate: (m: LlmModelSpec) => boolean
): LlmModelSpec {
  for (const slug of preferredSlugs) {
    const exact = models.find((m) => m.slug === slug);
    if (exact) return exact;
  }
  const matched = models.find(predicate);
  if (matched) return matched;
  const first = models[0];
  if (!first) {
    throw new Error("MODELS_CATALOG cannot be empty when building buying guides.");
  }
  return first;
}

export function resolveGuideBenchmarkModels(
  models: readonly LlmModelSpec[]
): GuideBenchmarkModels {
  const model8b = pickModel(
    models,
    ["qwen3-8b", "llama-3-1-8b-instruct", "qwen2-5-7b-instruct"],
    (m) =>
      !m.architecture.is_moe &&
      m.total_parameters_b >= 6.5 &&
      m.total_parameters_b <= 9.5
  );

  const model14b = pickModel(
    models,
    ["qwen3-14b", "phi-4", "gemma-3-12b-it"],
    (m) =>
      !m.architecture.is_moe &&
      m.total_parameters_b >= 11 &&
      m.total_parameters_b <= 16
  );

  const model32b = pickModel(
    models,
    ["qwen3-32b", "deepseek-r1-distill-qwen-32b", "qwen2-5-coder-32b-instruct"],
    (m) =>
      !m.architecture.is_moe &&
      m.total_parameters_b >= 26 &&
      m.total_parameters_b <= 36
  );

  const modelMoe30b = pickModel(
    models,
    ["qwen3-30b-a3b", "qwen3-coder-30b-a3b-instruct", "gpt-oss-20b"],
    (m) => m.architecture.is_moe && m.total_parameters_b >= 14 && m.total_parameters_b <= 50
  );

  const model70b = pickModel(
    models,
    [
      "llama-3-3-70b-instruct",
      "qwen2-5-72b-instruct",
      "deepseek-r1-distill-llama-70b",
    ],
    (m) =>
      !m.architecture.is_moe &&
      m.total_parameters_b >= 65 &&
      m.total_parameters_b <= 78
  );

  return {
    model8b,
    model14b,
    model32b,
    modelMoe30b,
    model70b,
  };
}

export function buildHardwareGuideRows(
  slugs: readonly string[],
  hardwareCatalog: readonly HardwareSpec[],
  modelsCatalog: readonly LlmModelSpec[],
  partners: PartnerIds = DEFAULT_PARTNER_IDS
): {
  benchmarks: GuideBenchmarkModels;
  rows: HardwareGuideRow[];
  runpodUrl: string;
} {
  const benchmarks = resolveGuideBenchmarkModels(modelsCatalog);
  const hwBySlug = new Map(hardwareCatalog.map((h) => [h.slug, h]));
  const evalOpts = {
    quant: SEO_CONFIG.default_quant,
    context_length: SEO_CONFIG.default_context,
    kv_cache_precision: "fp16" as const,
  };

  const rows: HardwareGuideRow[] = [];
  for (const slug of slugs) {
    const hw = hwBySlug.get(slug);
    if (!hw) continue;

    let compatibleCount = 0;
    for (const m of modelsCatalog) {
      const r = evaluateCompatibility(m, hw, evalOpts);
      if (r.fits_in_vram) compatibleCount += 1;
    }

    const eval8b = evaluateCompatibility(benchmarks.model8b, hw, evalOpts);
    const eval14b = evaluateCompatibility(benchmarks.model14b, hw, evalOpts);
    const eval32b = evaluateCompatibility(benchmarks.model32b, hw, evalOpts);
    const evalMoe30b = evaluateCompatibility(benchmarks.modelMoe30b, hw, evalOpts);
    const eval70b = evaluateCompatibility(benchmarks.model70b, hw, evalOpts);

    const tokPer100Usd8b =
      Math.round(
        (eval8b.estimated_tokens_per_sec / Math.max(1, hw.approx_price_usd)) *
          100 *
          10
      ) / 10;

    rows.push({
      hardware: hw,
      usableVramGb: eval8b.memory.usable_vram_default_gb,
      tunedVramGb: eval8b.memory.usable_vram_tuned_gb,
      compatibleCount,
      totalCatalogModels: modelsCatalog.length,
      eval8b,
      eval14b,
      eval32b,
      evalMoe30b,
      eval70b,
      tokPer100Usd8b,
      amazonUrl: buildAmazonAffiliateUrl(
        hw.affiliate_query,
        partners.amazonTag,
        partners.amazonDomain
      ),
      simulateHref: `/#hw=${encodeURIComponent(hw.slug)}&model=${encodeURIComponent(benchmarks.model32b.slug)}`,
    });
  }

  return {
    benchmarks,
    rows,
    runpodUrl: buildRunpodAffiliateUrl(partners),
  };
}
