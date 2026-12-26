import assert from "node:assert/strict";

import {
  detectLocalHardware,
  estimateCpuRamBandwidthGbps,
  isIntegratedGraphicsName,
  matchHardwareToCatalog,
  parseNvidiaSmiCsv,
  parseWindowsAdapterJson,
  pickCpuCatalogSlug,
} from "./detector.js";
import { evaluateModelOnHardware, loadBundledCatalog } from "./engine.js";
import { parseCliFlags, runCli } from "./index.js";

let passed = 0;
function test(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✔ ${name}`);
}

console.log("\n🧪 Running can-i-run-llm Lot 4 (Standalone CLI & Hardware Detector) Suite...\n");

const { hardware, models } = loadBundledCatalog();

test("1. parseNvidiaSmiCsv detects single and multi-GPU NVIDIA configurations accurately", () => {
  const single = parseNvidiaSmiCsv("NVIDIA GeForce RTX 4070 SUPER, 12282\n");
  assert.ok(single);
  assert.equal(single.vramGb, 12);
  assert.equal(single.count, 1);

  const matched4070S = matchHardwareToCatalog(
    single.name,
    single.vramGb,
    "nvidia",
    false,
    hardware
  );
  assert.equal(matched4070S.spec.slug, "rtx-4070-super-12gb");
  assert.equal(matched4070S.isExact, true);

  const dual3090 = parseNvidiaSmiCsv(
    "NVIDIA GeForce RTX 3090, 24576\nNVIDIA GeForce RTX 3090, 24576\n"
  );
  assert.ok(dual3090);
  assert.equal(dual3090.vramGb, 48);
  assert.equal(dual3090.count, 2);

  const matchedDual = matchHardwareToCatalog(
    dual3090.name,
    dual3090.vramGb,
    "nvidia",
    false,
    hardware
  );
  assert.equal(matchedDual.spec.slug, "dual-rtx-3090-48gb");
});

test("2. parseWindowsAdapterJson filters virtual display drivers and maps 64-bit VRAM bytes", () => {
  const rawWinJson = JSON.stringify([
    { Name: "Microsoft Basic Display Adapter", VramBytes: 0 },
    { Name: "Parsec Virtual Display Adapter", VramBytes: 0 },
    { Name: "AMD Radeon RX 7900 XTX", VramBytes: 25_769_803_776 },
  ]);

  const win = parseWindowsAdapterJson(rawWinJson);
  assert.ok(win);
  assert.equal(win.name, "AMD Radeon RX 7900 XTX");
  assert.equal(win.vramGb, 24);

  const matchedAmd = matchHardwareToCatalog(
    win.name,
    win.vramGb,
    "amd",
    false,
    hardware
  );
  assert.equal(matchedAmd.spec.slug, "rx-7900-xtx-24gb");
});

test("3. Apple Silicon unified memory matcher maps M4 16GB and M4 Max 64GB with realistic macOS limits", () => {
  const m4Mini = matchHardwareToCatalog(
    "Apple M4 16GB",
    16,
    "apple",
    true,
    hardware
  );
  assert.equal(m4Mini.spec.slug, "mac-mini-m4-16gb");

  const sample8b = models.find((m) => m.slug === "llama-3-1-8b-instruct") ?? models[0]!;
  const evalRes = evaluateModelOnHardware(sample8b, m4Mini.spec, "Q4_K_M", 8192);
  assert.equal(evalRes.usableVramGb, 11.5);
  assert.equal(evalRes.fitsInVram, true);
  assert.ok(evalRes.ollamaCommand.includes("ollama run "));
});

test("4. Office laptops & CPU-only hosts calibrate DDR bandwidth by thread count and map to laptop-cpu-* slugs", () => {
  // HP EliteBook Core i5-7200U (2c/4t, 7GB visible RAM, Intel HD Graphics 620)
  assert.equal(
    estimateCpuRamBandwidthGbps("Intel(R) Core(TM) i5-7200U CPU @ 2.50GHz", 4),
    22
  );
  assert.equal(
    estimateCpuRamBandwidthGbps("AMD Ryzen 7 7840U", 16),
    52
  );

  assert.equal(isIntegratedGraphicsName("Intel(R) HD Graphics 620"), true);
  assert.equal(isIntegratedGraphicsName("Intel(R) Iris(R) Xe Graphics"), true);
  assert.equal(isIntegratedGraphicsName("AMD Radeon(TM) Graphics"), true);
  assert.equal(isIntegratedGraphicsName("AMD Radeon RX 7900 XTX"), false);
  assert.equal(isIntegratedGraphicsName("AMD Ryzen AI Max+ 395"), false);

  assert.equal(pickCpuCatalogSlug(7), "laptop-cpu-8gb");
  assert.equal(pickCpuCatalogSlug(16), "laptop-cpu-16gb");
  assert.equal(pickCpuCatalogSlug(32), "desktop-cpu-32gb");
});

test("5. CLI flag parser & end-to-end execution succeed cleanly", () => {
  const parsed = parseCliFlags([
    "--gpu=rtx-4090-24gb",
    "--quant=q8_0",
    "--context=16384",
    "--top=5",
    "--no-color",
  ]);
  assert.equal(parsed.gpu, "rtx-4090-24gb");
  assert.equal(parsed.quant, "Q8_0");
  assert.equal(parsed.context, 16384);
  assert.equal(parsed.top, 5);

  const detected = detectLocalHardware(hardware, "laptop-cpu-8gb");
  assert.equal(detected.matchedSpec.slug, "laptop-cpu-8gb");

  const exitCode = runCli(["--gpu=laptop-cpu-8gb", "--top=4", "--no-color"]);
  assert.equal(exitCode, 0);
});

console.log(`\n✅ All ${passed} Lot 4 CLI tests passed!\n`);
