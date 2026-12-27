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
  tokToWordsPerSec,
} from "./commands.js";
import { buildHardwareGuideRows } from "./buying-guides.js";
import {
  cleanRendererLabel,
  matchBrowserHardwareProbe,
} from "./browser-detect.js";
import {
  getSponsorSlotConfigFromEnv,
  getStarterPackConfigFromEnv,
} from "./monetization-levers.js";
import {
  evaluateStripeSessionEligibility,
  isValidStripeSessionId,
  maskCustomerEmail,
  resolveCheckoutRedirectUrl,
} from "../worker-delivery.js";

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

test("3. buildMonetizationPlan switches between rescue_overflow and pro_local_setup accurately (PC & Mobile)", () => {
  const rtx4060 =
    HARDWARE_CATALOG.find((h) => h.slug === "rtx-4060-8gb") ??
    HARDWARE_CATALOG[0]!;
  const rtx5090 =
    HARDWARE_CATALOG.find((h) => h.slug === "rtx-5090-32gb") ??
    HARDWARE_CATALOG[0]!;
  const iphone8 =
    HARDWARE_CATALOG.find((h) => h.slug === "iphone-8gb") ??
    HARDWARE_CATALOG[0]!;

  const largeModel =
    MODELS_CATALOG.find((m) => m.total_parameters_b >= 65) ??
    MODELS_CATALOG[0]!;
  const smallModel =
    MODELS_CATALOG.find((m) => m.total_parameters_b <= 1.8) ??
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

  // Mobile fit recommends PocketPal AI + silent home Apple Mac Mini M4 (never internal PCIe stick)
  const mobileFitEval = evaluateCompatibility(smallModel, iphone8);
  const mobileProPlan = buildMonetizationPlan(
    smallModel,
    iphone8,
    mobileFitEval,
    HARDWARE_CATALOG
  );
  assert.equal(mobileProPlan.mode, "pro_local_setup");
  assert.ok(mobileProPlan.diagnosis.includes("PocketPal AI"));
  assert.ok(mobileProPlan.hardwareOffer.title.includes("Apple Mac Mini M4"));
});

test("4. Bilingual FR/EN localization & Zero-Jargon helpers translate badges, words/sec, and monetization plans", () => {
  assert.equal(tokToWordsPerSec(40), 30);
  assert.equal(tokToWordsPerSec(0), 0);

  const rtx4060 =
    HARDWARE_CATALOG.find((h) => h.slug === "rtx-4060-8gb") ??
    HARDWARE_CATALOG[0]!;
  const largeModel =
    MODELS_CATALOG.find((m) => m.total_parameters_b >= 65) ??
    MODELS_CATALOG[0]!;

  const enEval = evaluateCompatibility(largeModel, rtx4060, { locale: "en" });
  assert.ok(
    enEval.notes.some(
      (n) => n.includes("Insufficient VRAM") || n.includes("VRAM overflow")
    )
  );

  const enPres = getStatusPresentation("playable", "en");
  assert.equal(enPres.shortLabel, "Playable");
  assert.equal(enPres.label, "Smooth / Comfortable");
  assert.equal(enPres.badgeClass, "status-badge--playable");
  assert.equal(enPres.dotClass, "status-dot--playable");

  const enPlan = buildMonetizationPlan(
    largeModel,
    rtx4060,
    enEval,
    HARDWARE_CATALOG,
    undefined,
    "en"
  );
  assert.ok(enPlan.headline.includes("Your device lacks memory for this AI"));
  assert.ok(enPlan.runpodCtaLabel.includes("Use this AI online now"));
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

test("6. Browser WebGPU/WebGL auto-detector maps Smartphones (Android/iPhone/iPad), NVIDIA, Apple Silicon, and Laptops accurately", () => {
  assert.equal(
    cleanRendererLabel(
      "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Ti SUPER (0x00002705) Direct3D11 vs_5_0 ps_5_0, D3D11)"
    ),
    "NVIDIA GeForce RTX 4070 Ti SUPER"
  );

  // Android Flagship (Adreno 740) -> never misclassified as laptop!
  const androidFlagship = matchBrowserHardwareProbe(
    {
      renderer: "Adreno (TM) 740",
      vendor: "Qualcomm",
      platform: "Linux armv81",
      userAgent:
        "Mozilla/5.0 (Linux; Android 14; Pixel 8 Pro) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
      maxTouchPoints: 5,
    },
    HARDWARE_CATALOG
  );
  assert.equal(androidFlagship.isMobileDevice, true);
  assert.equal(androidFlagship.matchedSlug, "android-phone-12gb");
  assert.ok(androidFlagship.variantSlugs.includes("android-phone-8gb"));
  assert.ok(androidFlagship.variantSlugs.includes("android-phone-16gb"));

  // Android Midrange (Mali-G615) -> android-phone-8gb
  const androidMidrange = matchBrowserHardwareProbe(
    {
      renderer: "Mali-G615 MC2",
      vendor: "ARM",
      platform: "Linux aarch64",
      userAgent:
        "Mozilla/5.0 (Linux; Android 14; Mobile) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36",
      maxTouchPoints: 5,
    },
    HARDWARE_CATALOG
  );
  assert.equal(androidMidrange.isMobileDevice, true);
  assert.equal(androidMidrange.matchedSlug, "android-phone-8gb");

  // Apple iPhone -> iphone-8gb
  const iphoneMatch = matchBrowserHardwareProbe(
    {
      renderer: "Apple GPU",
      vendor: "Apple Inc.",
      platform: "iPhone",
      userAgent:
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
      maxTouchPoints: 5,
    },
    HARDWARE_CATALOG
  );
  assert.equal(iphoneMatch.isMobileDevice, true);
  assert.equal(iphoneMatch.matchedSlug, "iphone-8gb");
  assert.ok(iphoneMatch.variantSlugs.includes("iphone-ipad-12gb"));

  // Apple iPadOS with desktop-class MacIntel UA + touch points -> iphone-ipad-12gb
  const ipadDesktopUaMatch = matchBrowserHardwareProbe(
    {
      renderer: "Apple GPU",
      vendor: "Apple Inc.",
      platform: "MacIntel",
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
      maxTouchPoints: 5,
    },
    HARDWARE_CATALOG
  );
  assert.equal(ipadDesktopUaMatch.isMobileDevice, true);
  assert.equal(ipadDesktopUaMatch.matchedSlug, "iphone-ipad-12gb");

  const nvidiaMatch = matchBrowserHardwareProbe(
    {
      renderer:
        "ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Ti SUPER (0x00002705) Direct3D11 vs_5_0 ps_5_0, D3D11)",
      vendor: "Google Inc. (NVIDIA)",
      platform: "Win32",
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    },
    HARDWARE_CATALOG
  );
  assert.equal(nvidiaMatch.isMobileDevice, false);
  assert.equal(nvidiaMatch.matchedSlug, "rtx-4070-ti-super-16gb");
  assert.equal(nvidiaMatch.confidence, "exact");

  const appleMaxMatch = matchBrowserHardwareProbe(
    {
      renderer:
        "ANGLE (Apple, ANGLE Metal Renderer: Apple M4 Max, Unspecified Version)",
      vendor: "Google Inc. (Apple)",
      platform: "MacIntel",
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    },
    HARDWARE_CATALOG
  );
  assert.equal(appleMaxMatch.isMobileDevice, false);
  assert.equal(appleMaxMatch.matchedSlug, "macbook-pro-m4-max-64gb");
  assert.equal(appleMaxMatch.needsMemoryConfirmation, true);
  assert.ok(appleMaxMatch.variantSlugs.includes("macbook-pro-m4-max-128gb"));

  const safariMacMatch = matchBrowserHardwareProbe(
    {
      renderer: "Apple GPU",
      vendor: "Apple Inc.",
      platform: "MacIntel",
      userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15",
      maxTouchPoints: 0,
    },
    HARDWARE_CATALOG
  );
  assert.equal(safariMacMatch.isMobileDevice, false);
  assert.equal(safariMacMatch.matchedSlug, "mac-mini-m4-16gb");
  assert.equal(safariMacMatch.needsMemoryConfirmation, true);

  const elitebookMatch = matchBrowserHardwareProbe(
    {
      renderer:
        "ANGLE (Intel, Intel(R) HD Graphics 620 (0x00005916) Direct3D11 vs_5_0 ps_5_0, D3D11)",
      vendor: "Google Inc. (Intel)",
      deviceMemoryGb: 8,
      hardwareConcurrency: 4,
      platform: "Win32",
      userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)",
    },
    HARDWARE_CATALOG
  );
  assert.equal(elitebookMatch.isMobileDevice, false);
  assert.equal(elitebookMatch.matchedSlug, "laptop-cpu-8gb");
  assert.ok(elitebookMatch.variantSlugs.includes("laptop-cpu-16gb"));
});

test("7. Starter Pack & Sponsor Slot levers validate HTTPS checkout URLs and block javascript: URIs", () => {
  const defaultPack = getStarterPackConfigFromEnv({});
  assert.equal(defaultPack.checkoutUrl, null);
  assert.equal(defaultPack.priceFr, "14,90 €");
  assert.equal(defaultPack.priceEn, "$15");

  const unsafePack = getStarterPackConfigFromEnv({
    PUBLIC_STARTER_PACK_URL: "javascript:alert(1)",
  });
  assert.equal(unsafePack.checkoutUrl, null);

  const validPack = getStarterPackConfigFromEnv({
    PUBLIC_STARTER_PACK_URL: "https://buy.stripe.com/starter_pack_live",
  });
  assert.equal(
    validPack.checkoutUrl,
    "https://buy.stripe.com/starter_pack_live"
  );

  const emptySponsor = getSponsorSlotConfigFromEnv({});
  assert.equal(emptySponsor.activeSponsor, null);
  assert.equal(emptySponsor.monthlyPriceFr, "49 €/mois");

  const activeSponsor = getSponsorSlotConfigFromEnv({
    PUBLIC_SPONSOR_NAME: "TypingMind Pro",
    PUBLIC_SPONSOR_URL: "https://www.typingmind.com/?ref=canirun",
    PUBLIC_SPONSOR_TAGLINE_FR: "Interface ChatGPT privée multi-modèles",
    PUBLIC_SPONSOR_CHECKOUT_URL: "https://buy.stripe.com/sponsor_slot_live",
  });
  assert.ok(activeSponsor.activeSponsor);
  assert.equal(activeSponsor.activeSponsor.name, "TypingMind Pro");
  assert.equal(
    activeSponsor.selfServeCheckoutUrl,
    "https://buy.stripe.com/sponsor_slot_live"
  );
});

test("8. Direct Stripe Worker delivery validates session IDs, payment eligibility, link pinning, and email privacy masking", () => {
  assert.equal(
    isValidStripeSessionId("cs_live_a1B2c3D4e5F6g7H8i9J0k1L2m3N4"),
    true
  );
  assert.equal(
    isValidStripeSessionId("cs_test_99887766554433221100aabbccdd"),
    true
  );
  assert.equal(isValidStripeSessionId("cs_live_short"), false);
  assert.equal(isValidStripeSessionId("cs_live_../../etc/passwd12345678"), false);
  assert.equal(isValidStripeSessionId("pi_3Qxyz123456789012345678"), false);
  assert.equal(isValidStripeSessionId(""), false);

  assert.equal(maskCustomerEmail("jean@example.com"), "je***@example.com");
  assert.equal(maskCustomerEmail("a@domain.fr"), "a***@domain.fr");
  assert.equal(maskCustomerEmail(null), null);

  // Valid paid one-time Checkout Session
  const paidSession = {
    id: "cs_live_a1B2c3D4e5F6g7H8i9J0k1L2m3N4",
    object: "checkout.session",
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    payment_link: "plink_1Pack1490",
  };
  assert.deepEqual(evaluateStripeSessionEligibility(paidSession), {
    eligible: true,
  });
  assert.deepEqual(
    evaluateStripeSessionEligibility(paidSession, "plink_1Pack1490"),
    { eligible: true }
  );
  assert.deepEqual(
    evaluateStripeSessionEligibility(paidSession, "plink_DifferentSponsorLink"),
    { eligible: false, reason: "wrong_payment_link" }
  );

  // Reject subscription session trying to claim the one-time ZIP pack
  assert.deepEqual(
    evaluateStripeSessionEligibility({
      ...paidSession,
      mode: "subscription",
    }),
    { eligible: false, reason: "wrong_checkout_mode" }
  );

  // Reject unpaid or incomplete sessions
  assert.deepEqual(
    evaluateStripeSessionEligibility({
      ...paidSession,
      payment_status: "unpaid",
    }),
    { eligible: false, reason: "unpaid" }
  );
  assert.deepEqual(
    evaluateStripeSessionEligibility({
      ...paidSession,
      status: "open",
    }),
    { eligible: false, reason: "session_incomplete" }
  );
  assert.deepEqual(
    evaluateStripeSessionEligibility({
      ...paidSession,
      amount_total: 100,
    }),
    { eligible: false, reason: "underpaid_amount" }
  );
  assert.deepEqual(
    evaluateStripeSessionEligibility({
      ...paidSession,
      amount_total: 0,
      payment_status: "no_payment_required",
    }),
    { eligible: true }
  );

  // Runtime /api/checkout redirect resolver (blocks open redirects, http://, and credentials)
  const runtimeEnv = {
    PUBLIC_STARTER_PACK_URL: "https://buy.stripe.com/pack_1490",
    PUBLIC_SPONSOR_CHECKOUT_URL: "https://buy.stripe.com/sponsor_4900",
  };
  assert.equal(
    resolveCheckoutRedirectUrl("pack", runtimeEnv),
    "https://buy.stripe.com/pack_1490"
  );
  assert.equal(
    resolveCheckoutRedirectUrl("sponsor", runtimeEnv),
    "https://buy.stripe.com/sponsor_4900"
  );
  assert.equal(
    resolveCheckoutRedirectUrl("https://evil.example", runtimeEnv),
    null
  );
  assert.equal(
    resolveCheckoutRedirectUrl("pack", {
      PUBLIC_STARTER_PACK_URL: "http://buy.stripe.com/insecure",
    }),
    null
  );
  assert.equal(
    resolveCheckoutRedirectUrl("pack", {
      PUBLIC_STARTER_PACK_URL: "https://user:pass@buy.stripe.com/cred",
    }),
    null
  );
});

console.log(`\n✅ All ${passed} Lot 3 logic tests passed!\n`);
