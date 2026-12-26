#!/usr/bin/env node
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { detectLocalHardware } from "./detector.js";
import {
  QUANT_BITS,
  SITE_BASE_URL,
  type CliEvalResult,
  type QuantizationCode,
  computeUsableMemory,
  evaluateModelOnHardware,
  loadBundledCatalog,
} from "./engine.js";

export interface CliFlags {
  gpu?: string;
  model?: string;
  quant: QuantizationCode;
  context: number;
  top: number;
  json: boolean;
  noColor: boolean;
  help: boolean;
}

const VALID_QUANTS = new Set<string>(Object.keys(QUANT_BITS));

export function parseCliFlags(argv: readonly string[]): CliFlags {
  const flags: CliFlags = {
    quant: "Q4_K_M",
    context: 8192,
    top: 8,
    json: false,
    noColor: Boolean(process.env["NO_COLOR"]),
    help: false,
  };

  for (const arg of argv) {
    if (arg === "-h" || arg === "--help") {
      flags.help = true;
    } else if (arg === "--json") {
      flags.json = true;
    } else if (arg === "--no-color") {
      flags.noColor = true;
    } else if (arg.startsWith("--gpu=")) {
      const val = arg.slice("--gpu=".length).trim();
      if (val) flags.gpu = val;
    } else if (arg.startsWith("--model=")) {
      const val = arg.slice("--model=".length).trim();
      if (val) flags.model = val;
    } else if (arg.startsWith("--quant=")) {
      const val = arg.slice("--quant=".length).trim().toUpperCase();
      if (!VALID_QUANTS.has(val)) {
        throw new Error(
          `Invalid --quant="${val}". Allowed: ${Array.from(VALID_QUANTS).join(", ")}`
        );
      }
      flags.quant = val as QuantizationCode;
    } else if (arg.startsWith("--context=")) {
      const val = Number(arg.slice("--context=".length));
      if (!Number.isFinite(val) || val < 512 || val > 1048576) {
        throw new Error(
          `Invalid --context value. Must be between 512 and 1048576.`
        );
      }
      flags.context = Math.floor(val);
    } else if (arg.startsWith("--top=")) {
      const val = Number(arg.slice("--top=".length));
      if (!Number.isFinite(val) || val < 1 || val > 60) {
        throw new Error(`Invalid --top value. Must be between 1 and 60.`);
      }
      flags.top = Math.floor(val);
    } else {
      throw new Error(`Unknown argument "${arg}". Run with --help for usage.`);
    }
  }

  return flags;
}

function createPalette(enabled: boolean) {
  const wrap = (code: string, reset = "\x1b[0m") =>
    enabled ? (text: string) => `${code}${text}${reset}` : (text: string) => text;
  return {
    bold: wrap("\x1b[1m"),
    dim: wrap("\x1b[2m"),
    amber: wrap("\x1b[33m"),
    green: wrap("\x1b[32m"),
    red: wrap("\x1b[31m"),
    cyan: wrap("\x1b[36m"),
  };
}

function padEndVisible(str: string, width: number): string {
  const plain = str.replace(/\x1b\[[0-9;]*m/g, "");
  if (plain.length >= width) return str;
  return str + " ".repeat(width - plain.length);
}

function printHelp(): void {
  process.stdout.write(`
can-i-run-this-llm — Physics-based Local LLM VRAM, KV-Cache & Speed Detector

USAGE:
  npx can-i-run-this-llm [options]

OPTIONS:
  --gpu=<slug|name>     Simulate a specific GPU or Mac (e.g. --gpu=rtx-4090-24gb, --gpu="m4 max")
  --model=<query>       Inspect a specific LLM across quantizations (e.g. --model=qwen3-32b)
  --quant=<CODE>        GGUF quantization (FP16, Q8_0, Q6_K, Q5_K_M, Q4_K_M, IQ4_XS, Q3_K_M, IQ2_XXS)
  --context=<tokens>    Active context length in tokens (default: 8192)
  --top=<N>             Number of top compatible models to display (default: 8)
  --json                Emit structured JSON output for scripts/CI
  --no-color            Disable ANSI terminal colors
  -h, --help            Show this help message

WEB MATRIX & 128K SIMULATOR:
  ${SITE_BASE_URL}
`);
}

export function runCli(argv: readonly string[] = process.argv.slice(2)): number {
  let flags: CliFlags;
  try {
    flags = parseCliFlags(argv);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    process.stderr.write(`Error: ${msg}\n`);
    return 2;
  }

  if (flags.help) {
    printHelp();
    return 0;
  }

  const useColor = Boolean(process.stdout.isTTY) && !flags.noColor && !flags.json;
  const c = createPalette(useColor);

  const { hardware, models } = loadBundledCatalog();
  const detected = detectLocalHardware(hardware, flags.gpu);
  const hw = detected.matchedSpec;
  const usable = computeUsableMemory(hw, detected.liveMacWiredLimitGb);

  const filteredModels = flags.model
    ? models.filter((m) => {
        const q = flags.model!.toLowerCase();
        return (
          m.slug.includes(q) ||
          m.name.toLowerCase().includes(q) ||
          m.hf_repo_id.toLowerCase().includes(q)
        );
      })
    : models;

  if (filteredModels.length === 0) {
    process.stderr.write(
      `No model matching "${flags.model}" found in catalog (${models.length} models indexed).\n`
    );
    return 2;
  }

  const evaluations: CliEvalResult[] = filteredModels.map((m) =>
    evaluateModelOnHardware(
      m,
      hw,
      flags.quant,
      flags.context,
      detected.systemRamGb,
      detected.liveMacWiredLimitGb
    )
  );

  // Sort compatible high-capability models first (largest parameter count that still runs fast >= 18 tok/s)
  const compatibleFast = evaluations
    .filter((e) => e.fitsInVram && e.estimatedTokPerSec >= 8)
    .sort((a, b) => {
      if (b.model.total_parameters_b !== a.model.total_parameters_b) {
        return b.model.total_parameters_b - a.model.total_parameters_b;
      }
      return b.model.popularity_score - a.model.popularity_score;
    });

  const displayList = flags.model
    ? evaluations
    : compatibleFast.length > 0
      ? compatibleFast.slice(0, flags.top)
      : evaluations.slice(0, flags.top);

  const deepLinkUrl = flags.model && displayList[0]
    ? `${SITE_BASE_URL}/#model=${encodeURIComponent(displayList[0].model.slug)}&hw=${encodeURIComponent(hw.slug)}`
    : `${SITE_BASE_URL}/#hw=${encodeURIComponent(hw.slug)}`;

  if (flags.json) {
    process.stdout.write(
      `${JSON.stringify(
        {
          detected_hardware: {
            raw_name: detected.rawGpuName,
            matched_slug: hw.slug,
            matched_name: hw.name,
            detection_source: detected.detectionSource,
            physical_vram_gb: hw.vram_gb,
            usable_vram_gb: usable.defaultUsableGb,
            bandwidth_gbps: hw.bandwidth_gbps,
            system_ram_gb: detected.systemRamGb,
          },
          query: {
            quant: flags.quant,
            context_length: flags.context,
          },
          compatible_count: evaluations.filter((e) => e.fitsInVram).length,
          total_evaluated: evaluations.length,
          recommendations: displayList.map((r) => ({
            slug: r.model.slug,
            name: r.model.name,
            total_parameters_b: r.model.total_parameters_b,
            active_parameters_b: r.model.active_parameters_b,
            required_vram_gb: r.totalRequiredGb,
            estimated_tokens_per_sec: r.estimatedTokPerSec,
            status: r.status,
            fits_in_vram: r.fitsInVram,
            ollama_command: r.ollamaCommand,
          })),
          simulator_url: deepLinkUrl,
        },
        null,
        2
      )}\n`
    );
    return 0;
  }

  process.stdout.write("\n");
  process.stdout.write(
    `${c.bold(c.amber("⚡ CAN I RUN THIS LLM?"))} ${c.dim("— Local Hardware VRAM & Bandwidth Analyzer")}\n`
  );
  process.stdout.write(`${c.dim("─".repeat(76))}\n`);
  process.stdout.write(
    `  ${c.bold("Matériel détecté :")} ${c.cyan(hw.name)} ${c.dim(`[source: ${detected.detectionSource}]`)}\n`
  );
  process.stdout.write(
    `  ${c.bold("Mémoire GPU      :")} ${c.green(`${usable.defaultUsableGb} Go exploitables`)} ${c.dim(`(${hw.vram_gb} Go physiques · ${hw.bandwidth_gbps} Go/s · RAM hôte ${detected.systemRamGb} Go)`)}\n`
  );
  process.stdout.write(
    `  ${c.bold("Profil testé     :")} Quantization ${c.amber(flags.quant)} · Contexte ${c.amber(`${flags.context} tokens`)} · ${c.green(`${evaluations.filter((e) => e.fitsInVram).length}/${evaluations.length}`)} modèles compatibles\n`
  );
  process.stdout.write(`${c.dim("─".repeat(76))}\n\n`);

  const header =
    "  " +
    padEndVisible(c.bold("MODÈLE LLM"), 34) +
    padEndVisible(c.bold("PARAMS"), 13) +
    padEndVisible(c.bold("VRAM"), 11) +
    padEndVisible(c.bold("VITESSE"), 13) +
    c.bold("STATUT");
  process.stdout.write(`${header}\n`);

  for (const item of displayList) {
    const paramLabel = item.model.architecture.is_moe
      ? `${item.model.total_parameters_b}B (${item.model.active_parameters_b}B)`
      : `${item.model.total_parameters_b}B`;

    const speedLabel =
      item.estimatedTokPerSec > 0 ? `~${item.estimatedTokPerSec} tok/s` : "Swap";

    const statusBadge =
      item.status === "optimal"
        ? c.green("● Optimal")
        : item.status === "playable"
          ? c.amber("● Jouable")
          : item.status === "slow"
            ? c.amber(item.fitsInVram ? "◐ Lent (<10t/s)" : "◐ Offload RAM")
            : c.red("✕ VRAM Insuff.");

    const line =
      "  " +
      padEndVisible(item.model.name.slice(0, 32), 34) +
      padEndVisible(paramLabel, 13) +
      padEndVisible(`${item.totalRequiredGb} Go`, 11) +
      padEndVisible(speedLabel, 13) +
      statusBadge;
    process.stdout.write(`${line}\n`);
  }

  const bestPick = displayList.find((d) => d.fitsInVram);
  if (bestPick) {
    process.stdout.write(`\n  ${c.bold("🚀 Meilleur modèle prêt à lancer sur votre machine :")}\n`);
    if (bestPick.sysctlCommand) {
      process.stdout.write(`     ${c.amber(bestPick.sysctlCommand)}\n`);
    }
    process.stdout.write(`     ${c.green(bestPick.ollamaCommand)}\n`);
  } else {
    process.stdout.write(
      `\n  ${c.red("⚠ Aucun modèle sélectionné ne rentre en VRAM locale à cette quantization.")}\n`
    );
  }

  process.stdout.write(`\n${c.dim("─".repeat(76))}\n`);
  process.stdout.write(
    `  ${c.bold("🌐 Matrice interactive 4K→128K, 8 quantizations & GPU Cloud de secours :")}\n`
  );
  process.stdout.write(`     ${c.cyan(deepLinkUrl)}\n\n`);

  return 0;
}

const isMainModule =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isMainModule) {
  process.exitCode = runCli();
}
