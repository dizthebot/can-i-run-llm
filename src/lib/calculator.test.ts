import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { HardwareSpec, LlmModelSpec } from "../types/index.js";
import {
  MAX_CROSS_PAGES,
  calculateKvCacheGb,
  calculateWeightsGb,
  computeAllQuantFootprints,
  estimateActiveParametersB,
  evaluateCompatibility,
  findCheapestCompatibleHardware,
  findRecommendedQuantization,
  getUsableHardwareMemory,
  parseHfConfigToArchitecture,
  selectTopCrossPages,
} from "./calculator.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const hardwarePath = resolve(__dirname, "../../data/hardware.json");
const hardwareCatalog = JSON.parse(
  readFileSync(hardwarePath, "utf-8")
) as HardwareSpec[];

function findHw(slug: string): HardwareSpec {
  const found = hardwareCatalog.find((h) => h.slug === slug);
  assert.ok(found, `Hardware slug "${slug}" must exist in data/hardware.json`);
  return found;
}

function buildMockModel(
  partial: Omit<LlmModelSpec, "quant_footprints" | "updated_at">
): LlmModelSpec {
  return {
    ...partial,
    quant_footprints: computeAllQuantFootprints(partial.total_parameters_b),
    updated_at: "2026-12-26T00:00:00.000Z",
  };
}

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✔ ${name}`);
}

console.log("\n🧪 Running can-i-run-llm Lot 1 Verification Suite...\n");

test("1. data/hardware.json contains 68 valid, unique GPUs/Macs/APUs/CPUs/Mobiles with realistic OS caps", () => {
  assert.equal(
    hardwareCatalog.length,
    68,
    `Expected 68 hardware entries, got ${hardwareCatalog.length}`
  );

  const slugs = new Set<string>();
  const ranks = new Set<number>();

  for (const hw of hardwareCatalog) {
    assert.ok(!slugs.has(hw.slug), `Duplicate hardware slug: ${hw.slug}`);
    slugs.add(hw.slug);

    assert.ok(
      hw.popularity_rank >= 1 && hw.popularity_rank <= hardwareCatalog.length,
      `Invalid popularity_rank ${hw.popularity_rank} on ${hw.slug}`
    );
    assert.ok(
      !ranks.has(hw.popularity_rank),
      `Duplicate popularity_rank ${hw.popularity_rank}`
    );
    ranks.add(hw.popularity_rank);

    assert.ok(hw.vram_gb > 0, `Invalid vram_gb on ${hw.slug}`);
    assert.ok(hw.bandwidth_gbps > 0, `Invalid bandwidth_gbps on ${hw.slug}`);

    if (hw.category === "apple_silicon") {
      assert.equal(hw.memory_type, "unified");
      assert.ok(
        hw.gpu_alloc_ratio >= 0.7 && hw.gpu_alloc_ratio <= 0.75,
        `Apple Silicon ${hw.slug} gpu_alloc_ratio (${hw.gpu_alloc_ratio}) must reflect macOS ~72-75% default limit`
      );
      assert.ok(
        hw.os_overhead_gb >= 4.5,
        `Apple Silicon ${hw.slug} os_overhead_gb (${hw.os_overhead_gb}) must reserve >= 4.5 GB for macOS`
      );
    }

    if (hw.category === "mobile_device") {
      assert.equal(hw.memory_type, "unified");
      assert.ok(
        hw.gpu_alloc_ratio >= 0.45 && hw.gpu_alloc_ratio <= 0.6,
        `Mobile device ${hw.slug} gpu_alloc_ratio (${hw.gpu_alloc_ratio}) must reflect iOS/Android per-app RAM ceiling`
      );
    }
  }
});

test("2. parseHfConfigToArchitecture handles GQA, MHA fallback, Multimodal text_config, MoE, and DeepSeek MLA", () => {
  // GQA (Llama-3.1 8B style)
  const llamaGqa = parseHfConfigToArchitecture({
    model_type: "llama",
    hidden_size: 4096,
    num_hidden_layers: 32,
    num_attention_heads: 32,
    num_key_value_heads: 8,
    max_position_embeddings: 131072,
  });
  assert.equal(llamaGqa.attention_type, "gqa");
  assert.equal(llamaGqa.num_key_value_heads, 8);
  assert.equal(llamaGqa.head_dim, 128);
  assert.equal(llamaGqa.is_moe, false);

  // MHA fallback when num_key_value_heads is omitted
  const legacyMha = parseHfConfigToArchitecture({
    model_type: "llama",
    hidden_size: 4096,
    num_hidden_layers: 32,
    num_attention_heads: 32,
  });
  assert.equal(legacyMha.attention_type, "mha");
  assert.equal(legacyMha.num_key_value_heads, 32);

  // GQA KV cache at 32k must be exactly 4x smaller than MHA KV cache
  const kvGqa32k = calculateKvCacheGb(llamaGqa, 32768, "fp16");
  const kvMha32k = calculateKvCacheGb(legacyMha, 32768, "fp16");
  assert.equal(kvGqa32k, 4.29); // 2 * 32 * 8 * 128 * 32768 * 2 / 1e9 = 4.2949 GB
  assert.equal(kvMha32k, 17.18); // 4x larger

  // Multimodal VLM nested text_config with explicit head_dim (Gemma-3 style)
  const gemmaVlm = parseHfConfigToArchitecture({
    model_type: "gemma3",
    text_config: {
      hidden_size: 3840,
      num_hidden_layers: 48,
      num_attention_heads: 16,
      num_key_value_heads: 8,
      head_dim: 256,
      max_position_embeddings: 131072,
    },
  });
  assert.equal(gemmaVlm.num_hidden_layers, 48);
  assert.equal(gemmaVlm.head_dim, 256);
  assert.equal(gemmaVlm.attention_type, "gqa");

  // DeepSeek MLA compression
  const deepseekMla = parseHfConfigToArchitecture({
    model_type: "deepseek_v3",
    hidden_size: 7168,
    num_hidden_layers: 61,
    num_attention_heads: 128,
    num_key_value_heads: 128,
    kv_lora_rank: 512,
    qk_rope_head_dim: 64,
    n_routed_experts: 256,
    num_experts_per_tok: 8,
  });
  assert.equal(deepseekMla.attention_type, "mla");
  assert.equal(deepseekMla.is_moe, true);
  assert.equal(deepseekMla.num_experts, 256);
  assert.equal(deepseekMla.num_experts_per_tok, 8);

  const mlaKv32k = calculateKvCacheGb(deepseekMla, 32768, "fp16");
  // 61 * (512 + 64) * 32768 * 2 / 1e9 = 2.30 GB (massive compression vs standard MHA)
  assert.equal(mlaKv32k, 2.3);
});

test("3. Apple Silicon enforces default ~72-75% wired limit and detects sysctl iogpu.wired_limit_mb rescue", () => {
  const macMini16 = findHw("mac-mini-m4-16gb");
  const usable16 = getUsableHardwareMemory(macMini16);
  // min(16 * 0.72 = 11.52, 16 - 4.5 = 11.50) -> 11.5 GB default usable
  assert.equal(usable16.defaultUsableGb, 11.5);
  assert.equal(usable16.tunedUsableGb, 12.2);
  assert.ok(
    usable16.macosSysctlCommand?.startsWith(
      "sudo sysctl iogpu.wired_limit_mb="
    )
  );

  // Qwen 2.5 14B Q5_K_M (~9.96 GB weights + 1.57 GB KV @ 8k + 0.71 GB overhead = 12.24 GB)
  // Actually let's test Q4_K_M at 16384 context on 16GB Mac Mini:
  // 14.8B * 4.85 / 8 = 8.97 GB weights + KV(48 layers, 8 kv heads, 128 dim, 16384 ctx = 3.22 GB) + ~0.78 GB overhead = 12.97 GB -> exceeds 12.2 GB!
  // At 8192 context: 8.97 + 1.61 + 0.75 = 11.33 GB -> fits natively!
  // At 10240 context: 8.97 + 2.01 + 0.76 = 11.74 GB -> exceeds 11.5 GB default, fits in 12.2 GB sysctl tuned!
  const qwen14bArch = parseHfConfigToArchitecture({
    model_type: "qwen2",
    hidden_size: 5120,
    num_hidden_layers: 48,
    num_attention_heads: 40,
    num_key_value_heads: 8,
    max_position_embeddings: 32768,
  });

  const qwen14b = buildMockModel({
    slug: "qwen2.5-14b-instruct",
    hf_repo_id: "Qwen/Qwen2.5-14B-Instruct",
    name: "Qwen 2.5 14B Instruct",
    family: "Qwen",
    creator: "Alibaba",
    license: "apache-2.0",
    total_parameters_b: 14.8,
    active_parameters_b: 14.8,
    default_context_length: 8192,
    downloads_30d: 850000,
    likes: 1900,
    popularity_score: 950,
    architecture: qwen14bArch,
  });

  const eval8k = evaluateCompatibility(qwen14b, macMini16, {
    quant: "Q4_K_M",
    context_length: 8192,
  });
  assert.equal(eval8k.execution_mode, "full_gpu");
  assert.equal(eval8k.requires_macos_sysctl_tweak, false);

  const eval10k = evaluateCompatibility(qwen14b, macMini16, {
    quant: "Q4_K_M",
    context_length: 10240,
  });
  assert.equal(eval10k.execution_mode, "macos_wired_limit_tweak");
  assert.equal(eval10k.requires_macos_sysctl_tweak, true);
  assert.ok(eval10k.macos_sysctl_command);
  assert.equal(eval10k.suggested_kv_quant_fix, "q8_0");

  const eval32k = evaluateCompatibility(qwen14b, macMini16, {
    quant: "Q4_K_M",
    context_length: 32768,
  });
  assert.equal(eval32k.execution_mode, "insufficient_memory");
  assert.equal(eval32k.status, "incompatible");
});

test("4. MoE architecture separates VRAM footprint (all experts) from token generation speed (active experts)", () => {
  const mixtralArch = parseHfConfigToArchitecture({
    model_type: "mixtral",
    hidden_size: 4096,
    num_hidden_layers: 32,
    num_attention_heads: 32,
    num_key_value_heads: 8,
    num_local_experts: 8,
    num_experts_per_tok: 2,
    max_position_embeddings: 32768,
  });

  const estimatedActive = estimateActiveParametersB(46.7, mixtralArch);
  assert.ok(
    estimatedActive >= 11.5 && estimatedActive <= 16.5,
    `Expected Mixtral active params ~12.9-15.8B, got ${estimatedActive}`
  );

  const mixtral = buildMockModel({
    slug: "mixtral-8x7b-instruct",
    hf_repo_id: "mistralai/Mixtral-8x7B-Instruct-v0.1",
    name: "Mixtral 8x7B Instruct",
    family: "Mistral",
    creator: "Mistral AI",
    license: "apache-2.0",
    total_parameters_b: 46.7,
    active_parameters_b: 12.9,
    default_context_length: 8192,
    downloads_30d: 500000,
    likes: 3200,
    popularity_score: 880,
    architecture: mixtralArch,
  });

  // Must require ~28.3 GB weights in Q4_K_M (cannot fit full_gpu on single 24GB RTX 4090)
  assert.equal(calculateWeightsGb(46.7, "Q4_K_M"), 28.31);
  const rtx4090 = findHw("rtx-4090-24gb");
  const on4090 = evaluateCompatibility(mixtral, rtx4090, {
    quant: "Q4_K_M",
    context_length: 8192,
  });
  assert.equal(on4090.fits_in_vram, false);
  assert.equal(on4090.execution_mode, "partial_cpu_offload");

  // On MacBook Pro M4 Max 64GB (48GB default usable VRAM), fits 100% in VRAM AND runs at fast 12.9B speed (> 40 tok/s)
  const m4Max64 = findHw("macbook-pro-m4-max-64gb");
  const onM4Max = evaluateCompatibility(mixtral, m4Max64, {
    quant: "Q4_K_M",
    context_length: 8192,
  });
  assert.equal(onM4Max.fits_in_vram, true);
  assert.equal(onM4Max.execution_mode, "full_gpu");
  assert.equal(onM4Max.status, "optimal");
  assert.ok(
    onM4Max.estimated_tokens_per_sec >= 40,
    `Expected MoE token speed >= 40 tok/s on M4 Max 64GB, got ${onM4Max.estimated_tokens_per_sec}`
  );
});

test("5. SEO cross-page selector enforces MAX_CROSS_PAGES = 800 and prioritizes top models × hardware", () => {
  assert.equal(MAX_CROSS_PAGES, 800);

  const dummyArch = parseHfConfigToArchitecture({
    model_type: "llama",
    hidden_size: 4096,
    num_hidden_layers: 32,
    num_attention_heads: 32,
    num_key_value_heads: 8,
  });

  // 25 models × 60 GPUs = 1,500 total combinations -> must cap cleanly at 800
  const sampleModels: LlmModelSpec[] = Array.from({ length: 25 }, (_, idx) =>
    buildMockModel({
      slug: `model-${idx + 1}`,
      hf_repo_id: `org/model-${idx + 1}`,
      name: `Model ${idx + 1}`,
      family: "Llama",
      creator: "Meta",
      license: "llama3",
      total_parameters_b: 8,
      active_parameters_b: 8,
      default_context_length: 8192,
      downloads_30d: (25 - idx) * 50000,
      likes: (25 - idx) * 200,
      popularity_score: (25 - idx) * 100,
      architecture: dummyArch,
    })
  );

  const selected = selectTopCrossPages(sampleModels, hardwareCatalog);
  assert.equal(selected.length, 800);
  assert.equal(selected[0]?.model.slug, "model-1");
  assert.equal(selected[0]?.hardware.slug, "rtx-4090-24gb");

  // Also verify recommendation & cheapest upgrade helpers
  const rtx3060 = findHw("rtx-3060-12gb");
  const rec = findRecommendedQuantization(sampleModels[0]!, rtx3060, 8192);
  assert.equal(rec.evaluation.fits_in_vram, true);

  const cheapest = findCheapestCompatibleHardware(
    sampleModels[0]!,
    hardwareCatalog,
    { quant: "Q4_K_M", context_length: 8192 }
  );
  assert.ok(cheapest !== null);
  assert.ok(cheapest.hardware.approx_price_usd <= 300);
});

console.log(
  `\n✅ All ${passed} test suites passed! Lot 1 foundations verified.\n`
);
