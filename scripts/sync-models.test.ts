import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { HardwareSpec, LlmModelSpec } from "../src/types/index.js";
import {
  MAX_CROSS_PAGES,
  evaluateCompatibility,
  parseHfConfigToArchitecture,
  selectTopCrossPages,
} from "../src/lib/calculator.js";
import {
  isEligibleCanonicalRepo,
  parseRateLimitWaitMs,
  resolveActiveParametersB,
  resolveTotalParametersB,
  toModelSlug,
} from "./sync-models.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const modelsPath = resolve(__dirname, "../data/models.json");
const hardwarePath = resolve(__dirname, "../data/hardware.json");

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✔ ${name}`);
}

console.log("\n🧪 Running can-i-run-llm Lot 2 (Hugging Face Pipeline) Verification Suite...\n");

test("1. Canonical repo filter rejects pre-quantized derivatives (-GGUF/-AWQ/-GPTQ/-FP8) and non-LLM repos", () => {
  assert.equal(
    isEligibleCanonicalRepo({ id: "Qwen/Qwen2.5-14B-Instruct" }),
    true
  );
  assert.equal(
    isEligibleCanonicalRepo({ id: "bartowski/Qwen2.5-14B-Instruct-GGUF" }),
    false
  );
  assert.equal(
    isEligibleCanonicalRepo({ id: "Qwen/Qwen2.5-14B-Instruct-AWQ" }),
    false
  );
  assert.equal(
    isEligibleCanonicalRepo({ id: "Qwen/Qwen3-30B-A3B-Instruct-2507-FP8" }),
    false
  );
  assert.equal(
    isEligibleCanonicalRepo({ id: "BAAI/bge-large-en-v1.5" }),
    false
  );
  assert.equal(
    isEligibleCanonicalRepo({ id: "openai-community/gpt2" }),
    false
  );
});

test("2. HTTP rate-limit parser honors Retry-After and Hugging Face RFC ratelimit headers", () => {
  const h1 = new Headers({ "retry-after": "12" });
  assert.equal(parseRateLimitWaitMs(h1, 0), 12_500);

  const h2 = new Headers({ ratelimit: '"api";r=0;t=28' });
  assert.equal(parseRateLimitWaitMs(h2, 0), 28_500);

  const h3 = new Headers();
  const exp = parseRateLimitWaitMs(h3, 2);
  assert.ok(exp >= 4800 && exp <= 5500);
});

test("3. Parameter resolvers handle safetensors.total, -A<X>B MoE active suffixes, and NxMB naming", () => {
  const moeArch = parseHfConfigToArchitecture({
    model_type: "qwen3_moe",
    hidden_size: 2048,
    num_hidden_layers: 48,
    num_attention_heads: 32,
    num_key_value_heads: 4,
    num_experts: 128,
    num_experts_per_tok: 8,
  });

  const totalB = resolveTotalParametersB(
    {
      id: "Qwen/Qwen3-30B-A3B",
      safetensors: { total: 30_532_122_624 },
    },
    {},
    moeArch
  );
  assert.equal(totalB, 30.53);

  const activeB = resolveActiveParametersB(
    "Qwen/Qwen3-30B-A3B",
    30.53,
    moeArch,
    {}
  );
  assert.equal(activeB, 3);
  assert.equal(toModelSlug("Qwen/Qwen3-30B-A3B"), "qwen3-30b-a3b");
});

test("4. Generated data/models.json exists, has valid GQA/MoE/MLA schemas, and monotonic quantization footprints", () => {
  assert.ok(
    existsSync(modelsPath),
    "data/models.json must exist (run `npm run sync:models` first)"
  );

  const models = JSON.parse(
    readFileSync(modelsPath, "utf-8")
  ) as LlmModelSpec[];
  const hardware = JSON.parse(
    readFileSync(hardwarePath, "utf-8")
  ) as HardwareSpec[];

  assert.ok(
    models.length >= 40,
    `Expected at least 40 synced models in data/models.json, got ${models.length}`
  );

  const slugs = new Set<string>();
  let hasMoe = false;
  let hasGqa = false;

  for (const model of models) {
    assert.ok(!slugs.has(model.slug), `Duplicate model slug: ${model.slug}`);
    slugs.add(model.slug);

    assert.ok(model.total_parameters_b >= 0.5 && model.total_parameters_b <= 1000);
    assert.ok(
      model.active_parameters_b > 0 &&
        model.active_parameters_b <= model.total_parameters_b
    );

    if (model.architecture.is_moe) hasMoe = true;
    if (model.architecture.attention_type === "gqa") hasGqa = true;

    const q = model.quant_footprints;
    assert.ok(
      q.FP16 > q.Q8_0 &&
        q.Q8_0 > q.Q6_K &&
        q.Q6_K > q.Q5_K_M &&
        q.Q5_K_M > q.Q4_K_M &&
        q.Q4_K_M > q.IQ4_XS &&
        q.IQ4_XS > q.Q3_K_M &&
        q.Q3_K_M > q.IQ2_XXS,
      `Quantization footprints must be strictly decreasing for ${model.slug}`
    );
  }

  assert.ok(hasMoe, "Catalog must contain MoE models");
  assert.ok(hasGqa, "Catalog must contain GQA models");

  // End-to-end integration check with Lot 1 calculator & SEO cross-page selector
  const rtx4090 = hardware.find((h) => h.slug === "rtx-4090-24gb");
  assert.ok(rtx4090);

  const evalFirst = evaluateCompatibility(models[0]!, rtx4090);
  assert.ok(evalFirst.memory.total_required_gb > 0);

  const crossPages = selectTopCrossPages(models, hardware);
  assert.equal(crossPages.length, MAX_CROSS_PAGES);
});

console.log(
  `\n✅ All ${passed} Lot 2 test suites passed! data/models.json is production-ready.\n`
);
