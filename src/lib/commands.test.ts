import assert from "node:assert/strict";

import {
  HARDWARE_CATALOG,
  INDEXED_CROSS_SLUGS,
  MODELS_CATALOG,
  TOP_CROSS_PAGES,
  getPairHref,
} from "./catalog.js";
import { MAX_CROSS_PAGES, evaluateCompatibility } from "./calculator.js";
import {
  buildCrossPairSlug,
  buildMonetizationPlan,
  generateRuntimeCommands,
  getStatusPresentation,
} from "./commands.js";
import { buildHardwareGuideRows } from "./buying-guides.js";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✔ ${name}`);
}

console.log("\n🧪 Running can-i-run-llm Lot 3 (Commands, Monetization & SEO Routing) Suite...\n");

test("1. Catalog generates exact MAX_CROSS_PAGES = 800 indexed pairs and zero-404 internal links", () => {
  assert.equal(TOP_CROSS_PAGES.length, MAX_CROSS_PAGES);
  assert.equal(INDEXED_CROSS_SLUGS.size, MAX_CROSS_PAGES);

  const firstPair = TOP_CROSS_PAGES[0]!;
  const indexedHref = getPairHref(
    firstPair.model.slug,
    firstPair.hardware.slug
  );
  assert.equal(
    indexedHref,
    `/run/${buildCrossPairSlug(firstPair.model.slug, firstPair.hardware.slug)}`
  );

  const leastModel = MODELS_CATALOG[MODELS_CATALOG.length - 1]!;
  const leastHw = HARDWARE_CATALOG[HARDWARE_CATALOG.length - 1]!;
  const nonIndexedSlug = buildCrossPairSlug(leastModel.slug, leastHw.slug);
  if (!INDEXED_CROSS_SLUGS.has(nonIndexedSlug)) {
    const fallbackHref = getPairHref(leastModel.slug, leastHw.slug);
    assert.ok(
      fallbackHref.startsWith("/#model="),
      `Unindexed pair must fall back to interactive simulator anchor, got ${fallbackHref}`
    );
  }
});

test("2. generateRuntimeCommands emits valid Ollama & llama-cli flags including KV cache quantization", () => {
  const model = MODELS_CATALOG[0]!;
  const hw =
    HARDWARE_CATALOG.find((h) => h.slug === "rtx-3060-12gb") ??
    HARDWARE_CATALOG[0]!;

  const res = evaluateCompatibility(model, hw, {
    quant: "Q4_K_M",
    context_length: 16384,
    kv_cache_precision: "q8_0",
  });
  const cmds = generateRuntimeCommands(model, res);

  assert.ok(cmds.ollamaCommand.includes("OLLAMA_CONTEXT_LENGTH=16384"));
  assert.ok(cmds.ollamaCommand.includes("OLLAMA_KV_CACHE_TYPE=q8_0"));
  assert.ok(cmds.ollamaCommand.includes("ollama run "));
  assert.ok(cmds.llamaCppCommand.includes("llama-cli -hf "));
  assert.ok(cmds.llamaCppCommand.includes("-c 16384"));
  assert.ok(cmds.llamaCppCommand.includes("-ctk q8_0 -ctv q8_0"));
});

test("3. buildMonetizationPlan switches between rescue_overflow and pro_local_setup accurately", () => {
  const rtx4060 =
    HARDWARE_CATALOG.find((h) => h.slug === "rtx-4060-8gb") ??
    HARDWARE_CATALOG[0]!;
  const rtx5090 =
    HARDWARE_CATALOG.find((h) => h.slug === "rtx-5090-32gb") ??
    HARDWARE_CATALOG[0]!;

  const largeModel =
    MODELS_CATALOG.find((m) => m.total_parameters_b >= 65) ??
    MODELS_CATALOG[0]!;
  const smallModel =
    MODELS_CATALOG.find((m) => m.total_parameters_b <= 8.5) ??
    MODELS_CATALOG[0]!;

  const overflowEval = evaluateCompatibility(largeModel, rtx4060);
  const rescuePlan = buildMonetizationPlan(
    largeModel,
    rtx4060,
    overflowEval,
    HARDWARE_CATALOG
  );
  assert.equal(rescuePlan.mode, "rescue_overflow");
  assert.ok(rescuePlan.runpodUrl.includes("runpod.io/console/deploy"));
  assert.ok(rescuePlan.runpodUrl.includes("ref=rxs6yigy"));
  assert.ok(rescuePlan.hardwareOffer.url.includes("www.amazon.fr"));
  assert.ok(rescuePlan.hardwareOffer.url.includes("tag=jybze-21"));

  const usRescuePlan = buildMonetizationPlan(
    largeModel,
    rtx4060,
    overflowEval,
    HARDWARE_CATALOG,
    {
      runpodRef: "rxs6yigy",
      runpodTemplateId: "runpod-ollama-vllm",
      amazonTag: "jybzer-20",
    }
  );
  assert.ok(usRescuePlan.hardwareOffer.url.includes("www.amazon.com"));
  assert.ok(usRescuePlan.hardwareOffer.url.includes("tag=jybzer-20"));

  const fitEval = evaluateCompatibility(smallModel, rtx5090);
  const proPlan = buildMonetizationPlan(
    smallModel,
    rtx5090,
    fitEval,
    HARDWARE_CATALOG
  );
  assert.equal(proPlan.mode, "pro_local_setup");
});

test("4. Bilingual FR/EN localization translates status badges, physics notes, and monetization plans", () => {
  const rtx4060 =
    HARDWARE_CATALOG.find((h) => h.slug === "rtx-4060-8gb") ??
    HARDWARE_CATALOG[0]!;
  const largeModel =
    MODELS_CATALOG.find((m) => m.total_parameters_b >= 65) ??
    MODELS_CATALOG[0]!;

  const enEval = evaluateCompatibility(largeModel, rtx4060, { locale: "en" });
  assert.ok(
    enEval.notes.some((n) => n.includes("Insufficient VRAM") || n.includes("VRAM overflow"))
  );

  const enPres = getStatusPresentation("playable", "en");
  assert.equal(enPres.shortLabel, "Playable");

  const enPlan = buildMonetizationPlan(
    largeModel,
    rtx4060,
    enEval,
    HARDWARE_CATALOG,
    undefined,
    "en"
  );
  assert.ok(enPlan.headline.includes("VRAM Overflow Detected"));
  assert.ok(enPlan.runpodCtaLabel.includes("Deploy on"));
});

test("5. Hardware buying guides compute live compatibility counts, tok/s per $100, and Amazon.fr/RunPod affiliate links", () => {
  const gpuGuide = buildHardwareGuideRows(
    ["rtx-3060-12gb", "rtx-3090-24gb", "rtx-5090-32gb"],
    HARDWARE_CATALOG,
    MODELS_CATALOG
  );
  assert.equal(gpuGuide.rows.length, 3);
  assert.ok(gpuGuide.runpodUrl.includes("ref=rxs6yigy"));

  const [r3060, r3090, r5090] = gpuGuide.rows;
  assert.ok(r3060 && r3090 && r5090);
  assert.ok(r5090.compatibleCount >= r3090.compatibleCount);
  assert.ok(r3090.compatibleCount >= r3060.compatibleCount);
  assert.ok(r3090.amazonUrl.includes("www.amazon.fr"));
  assert.ok(r3090.amazonUrl.includes("tag=jybze-21"));
  assert.ok(r3090.tokPer100Usd8b > 0);
});

console.log(`\n✅ All ${passed} Lot 3 logic tests passed!\n`);
