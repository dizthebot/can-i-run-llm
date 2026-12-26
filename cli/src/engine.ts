import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export type HardwareVendor = "nvidia" | "amd" | "apple" | "intel" | "mobile";
export type MemoryArchitecture = "dedicated" | "unified";
export type QuantizationCode =
  | "FP16"
  | "Q8_0"
  | "Q6_K"
  | "Q5_K_M"
  | "Q4_K_M"
  | "IQ4_XS"
  | "Q3_K_M"
  | "IQ2_XXS";

export interface CliHardwareSpec {
  slug: string;
  name: string;
  vendor: HardwareVendor;
  category: string;
  memory_type: MemoryArchitecture;
  vram_gb: number;
  bandwidth_gbps: number;
  gpu_alloc_ratio: number;
  os_overhead_gb: number;
  efficiency_factor: number;
  popularity_rank: number;
  approx_price_usd: number;
  affiliate_query: string;
}

export interface CliModelArchitecture {
  model_type: string;
  attention_type: "mha" | "gqa" | "mqa" | "mla";
  num_hidden_layers: number;
  hidden_size: number;
  num_attention_heads: number;
  num_key_value_heads: number;
  head_dim: number;
  is_moe: boolean;
  num_experts?: number;
  num_experts_per_tok?: number;
  kv_lora_rank?: number;
  qk_rope_head_dim?: number;
  max_position_embeddings: number;
}

export interface CliModelSpec {
  slug: string;
  hf_repo_id: string;
  name: string;
  family: string;
  creator: string;
  total_parameters_b: number;
  active_parameters_b: number;
  default_context_length: number;
  ollama_model?: string;
  gguf_repo_id?: string;
  popularity_score: number;
  architecture: CliModelArchitecture;
  quant_footprints: Record<QuantizationCode, number>;
}

export interface CliEvalResult {
  model: CliModelSpec;
  quant: QuantizationCode;
  contextLength: number;
  weightsGb: number;
  kvCacheGb: number;
  overheadGb: number;
  totalRequiredGb: number;
  usableVramGb: number;
  tunedVramGb: number;
  fitsInVram: boolean;
  requiresSysctlTweak: boolean;
  sysctlCommand?: string;
  status: "optimal" | "playable" | "slow" | "incompatible";
  estimatedTokPerSec: number;
  ollamaCommand: string;
}

export const QUANT_BITS: Readonly<Record<QuantizationCode, number>> = {
  FP16: 16.0,
  Q8_0: 8.5,
  Q6_K: 6.56,
  Q5_K_M: 5.69,
  Q4_K_M: 4.85,
  IQ4_XS: 4.25,
  Q3_K_M: 3.91,
  IQ2_XXS: 2.38,
};

export const SITE_BASE_URL = "https://can-i-run-llm.j-regnier3107.workers.dev";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

function resolveDataFile(filename: string): string {
  const embeddedPath = resolve(__dirname, "./data", filename);
  if (existsSync(embeddedPath)) {
    return embeddedPath;
  }
  const monorepoPath = resolve(__dirname, "../../data", filename);
  if (existsSync(monorepoPath)) {
    return monorepoPath;
  }
  throw new Error(`Unable to locate ${filename} in CLI package or workspace.`);
}

export function loadBundledCatalog(): {
  hardware: CliHardwareSpec[];
  models: CliModelSpec[];
} {
  const hardware = JSON.parse(
    readFileSync(resolveDataFile("hardware.json"), "utf-8")
  ) as CliHardwareSpec[];
  const models = JSON.parse(
    readFileSync(resolveDataFile("models.json"), "utf-8")
  ) as CliModelSpec[];
  return { hardware, models };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function computeUsableMemory(
  hw: CliHardwareSpec,
  liveMacWiredLimitGb?: number
): {
  defaultUsableGb: number;
  tunedUsableGb: number;
  sysctlCommand?: string;
} {
  if (hw.memory_type === "dedicated") {
    const usable = round2(Math.max(0, hw.vram_gb - hw.os_overhead_gb));
    return { defaultUsableGb: usable, tunedUsableGb: usable };
  }

  let defaultUsableGb = round2(
    Math.max(
      0,
      Math.min(hw.vram_gb * hw.gpu_alloc_ratio, hw.vram_gb - hw.os_overhead_gb)
    )
  );

  if (hw.category === "mobile_device") {
    return { defaultUsableGb, tunedUsableGb: defaultUsableGb };
  }

  if (
    hw.category === "apple_silicon" &&
    typeof liveMacWiredLimitGb === "number" &&
    liveMacWiredLimitGb > defaultUsableGb &&
    liveMacWiredLimitGb < hw.vram_gb
  ) {
    defaultUsableGb = round2(liveMacWiredLimitGb);
  }

  if (hw.category === "apple_silicon") {
    const maxSafeRatio =
      hw.vram_gb >= 64 ? 0.88 : hw.vram_gb >= 36 ? 0.85 : 0.8;
    const minReserve = Math.max(3.8, hw.os_overhead_gb - 1.0);
    const tunedUsableGb = round2(
      Math.max(
        defaultUsableGb,
        Math.min(hw.vram_gb * maxSafeRatio, hw.vram_gb - minReserve)
      )
    );
    const wiredMb = Math.floor(tunedUsableGb * 1024);
    return {
      defaultUsableGb,
      tunedUsableGb,
      sysctlCommand: `sudo sysctl iogpu.wired_limit_mb=${wiredMb}`,
    };
  }

  const tunedUsableGb = round2(
    Math.max(
      defaultUsableGb,
      Math.min(hw.vram_gb * 0.85, hw.vram_gb - hw.os_overhead_gb)
    )
  );
  return { defaultUsableGb, tunedUsableGb };
}

export function evaluateModelOnHardware(
  model: CliModelSpec,
  hw: CliHardwareSpec,
  quant: QuantizationCode = "Q4_K_M",
  contextLength = 8192,
  systemRamGb = 16,
  liveMacWiredLimitGb?: number
): CliEvalResult {
  const bpw = QUANT_BITS[quant];
  const weightsGb =
    model.quant_footprints[quant] ??
    round2((model.total_parameters_b * bpw) / 8);
  const activeWeightsGb = round2((model.active_parameters_b * bpw) / 8);

  const arch = model.architecture;
  const kvBytes =
    arch.attention_type === "mla" &&
    typeof arch.kv_lora_rank === "number" &&
    typeof arch.qk_rope_head_dim === "number"
      ? arch.num_hidden_layers *
        (arch.kv_lora_rank + arch.qk_rope_head_dim) *
        contextLength *
        2
      : arch.num_hidden_layers *
        (2 * arch.num_key_value_heads * arch.head_dim) *
        contextLength *
        2;
  const kvCacheGb = round2(kvBytes / 1e9);

  const overheadGb = round2(
    0.45 +
      Math.min(2.2, model.active_parameters_b * 0.018) +
      (contextLength / 32768) * 0.14
  );
  const totalRequiredGb = round2(weightsGb + kvCacheGb + overheadGb);
  const mem = computeUsableMemory(hw, liveMacWiredLimitGb);
  const trafficPerTokGb = Math.max(0.15, activeWeightsGb + kvCacheGb * 0.5);

  let fitsInVram = false;
  let requiresSysctlTweak = false;
  let estimatedTokPerSec = 0;
  let status: CliEvalResult["status"] = "incompatible";

  if (totalRequiredGb <= mem.defaultUsableGb) {
    fitsInVram = true;
    estimatedTokPerSec = round1(
      (hw.bandwidth_gbps * hw.efficiency_factor) / trafficPerTokGb
    );
    status =
      estimatedTokPerSec >= 25
        ? "optimal"
        : estimatedTokPerSec >= 10
          ? "playable"
          : "slow";
  } else if (
    hw.memory_type === "unified" &&
    totalRequiredGb <= mem.tunedUsableGb
  ) {
    fitsInVram = true;
    requiresSysctlTweak = hw.vendor === "apple";
    estimatedTokPerSec = round1(
      (hw.bandwidth_gbps * hw.efficiency_factor * 0.96) / trafficPerTokGb
    );
    status = estimatedTokPerSec >= 10 ? "playable" : "slow";
  } else if (hw.memory_type === "dedicated") {
    const deficit = round2(totalRequiredGb - mem.defaultUsableGb);
    const maxOffload = Math.min(Math.max(4, systemRamGb * 0.6), weightsGb * 0.45);
    if (
      deficit <= maxOffload &&
      mem.defaultUsableGb > overheadGb + kvCacheGb * 0.5
    ) {
      const gpuFrac = Math.max(
        0.1,
        Math.min(0.95, (weightsGb - deficit) / Math.max(0.1, weightsGb))
      );
      const tGpu =
        (trafficPerTokGb * gpuFrac) /
        (hw.bandwidth_gbps * hw.efficiency_factor);
      const tCpu = (trafficPerTokGb * (1 - gpuFrac)) / (52 * 0.65);
      estimatedTokPerSec = round1(1 / (tGpu + tCpu + 0.0035));
      status = "slow";
    }
  }

  const ggufRepo =
    model.gguf_repo_id ??
    `bartowski/${model.hf_repo_id.split("/")[1] ?? model.slug}-GGUF`;
  const envPrefix =
    contextLength !== 4096 ? `OLLAMA_CONTEXT_LENGTH=${contextLength} ` : "";
  const ollamaTarget =
    model.ollama_model && quant === "Q4_K_M"
      ? model.ollama_model
      : `hf.co/${ggufRepo}:${quant}`;

  const out: CliEvalResult = {
    model,
    quant,
    contextLength,
    weightsGb,
    kvCacheGb,
    overheadGb,
    totalRequiredGb,
    usableVramGb: mem.defaultUsableGb,
    tunedVramGb: mem.tunedUsableGb,
    fitsInVram,
    requiresSysctlTweak,
    status,
    estimatedTokPerSec,
    ollamaCommand: `${envPrefix}ollama run ${ollamaTarget}`,
  };

  if (requiresSysctlTweak && mem.sysctlCommand) {
    out.sysctlCommand = mem.sysctlCommand;
  }

  return out;
}
