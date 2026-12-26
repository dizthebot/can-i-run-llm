import type {
  AttentionMechanism,
  CalculationOptions,
  CompatibilityResult,
  CompatibilityStatus,
  ExecutionMode,
  HardwareSpec,
  HuggingFaceRawConfig,
  KvCachePrecision,
  LlmModelSpec,
  ModelArchitecture,
  ProgrammaticSeoConfig,
  QuantizationCode,
  QuantizationSpec,
} from "../types/index.js";

export const MAX_CROSS_PAGES = 800;

export const SEO_CONFIG: ProgrammaticSeoConfig = {
  max_cross_pages: MAX_CROSS_PAGES,
  default_quant: "Q4_K_M",
  default_context: 8192,
  site_url: "https://can-i-run-llm.j-regnier3107.workers.dev",
};

export const QUANTIZATION_ORDER: readonly QuantizationCode[] = [
  "FP16",
  "Q8_0",
  "Q6_K",
  "Q5_K_M",
  "Q4_K_M",
  "IQ4_XS",
  "Q3_K_M",
  "IQ2_XXS",
] as const;

export const QUANTIZATION_SPECS: Record<QuantizationCode, QuantizationSpec> = {
  FP16: {
    code: "FP16",
    label: "FP16 / BF16 (16-bit)",
    bits_per_weight: 16.0,
    quality_label: "Référence sans perte",
    quality_label_en: "Lossless reference",
    ollama_tag_suffix: "fp16",
    gguf_file_Hint: "f16.gguf",
    recommended_min_params_b: 0.5,
  },
  Q8_0: {
    code: "Q8_0",
    label: "Q8_0 (8-bit GGUF)",
    bits_per_weight: 8.5,
    quality_label: "Indiscernable du FP16",
    quality_label_en: "Virtually indistinguishable from FP16",
    ollama_tag_suffix: "q8_0",
    gguf_file_Hint: "Q8_0.gguf",
    recommended_min_params_b: 0.5,
  },
  Q6_K: {
    code: "Q6_K",
    label: "Q6_K (6-bit K-Quant)",
    bits_per_weight: 6.56,
    quality_label: "Qualité quasi-native",
    quality_label_en: "Near-native quality",
    ollama_tag_suffix: "q6_K",
    gguf_file_Hint: "Q6_K.gguf",
    recommended_min_params_b: 1.0,
  },
  Q5_K_M: {
    code: "Q5_K_M",
    label: "Q5_K_M (5-bit Medium)",
    bits_per_weight: 5.69,
    quality_label: "Excellent équilibre précision/VRAM",
    quality_label_en: "Great accuracy / VRAM balance",
    ollama_tag_suffix: "q5_K_M",
    gguf_file_Hint: "Q5_K_M.gguf",
    recommended_min_params_b: 1.5,
  },
  Q4_K_M: {
    code: "Q4_K_M",
    label: "Q4_K_M (4-bit Sweet Spot)",
    bits_per_weight: 4.85,
    quality_label: "Recommandé (meilleur ratio VRAM/qualité)",
    quality_label_en: "Recommended (best VRAM / quality sweet spot)",
    ollama_tag_suffix: "q4_K_M",
    gguf_file_Hint: "Q4_K_M.gguf",
    recommended_min_params_b: 3.0,
  },
  IQ4_XS: {
    code: "IQ4_XS",
    label: "IQ4_XS (4-bit iMatrix)",
    bits_per_weight: 4.25,
    quality_label: "Compact optimisé iMatrix",
    quality_label_en: "Compact iMatrix-optimized 4-bit",
    ollama_tag_suffix: "iq4_XS",
    gguf_file_Hint: "IQ4_XS.gguf",
    recommended_min_params_b: 7.0,
  },
  Q3_K_M: {
    code: "Q3_K_M",
    label: "Q3_K_M (3-bit Medium)",
    bits_per_weight: 3.91,
    quality_label: "Dégradation modérée (modèles >= 14B)",
    quality_label_en: "Moderate degradation (models >= 14B)",
    ollama_tag_suffix: "q3_K_M",
    gguf_file_Hint: "Q3_K_M.gguf",
    recommended_min_params_b: 14.0,
  },
  IQ2_XXS: {
    code: "IQ2_XXS",
    label: "IQ2_XXS (2-bit Extreme)",
    bits_per_weight: 2.38,
    quality_label: "Urgence VRAM uniquement (70B+)",
    quality_label_en: "Emergency VRAM compression only (70B+)",
    ollama_tag_suffix: "iq2_XXS",
    gguf_file_Hint: "IQ2_XXS.gguf",
    recommended_min_params_b: 70.0,
  },
};

/** Bytes per scalar element in KV cache (including block scale overhead for quantized KV) */
export const KV_BYTES_PER_ELEMENT: Record<KvCachePrecision, number> = {
  fp16: 2.0,
  q8_0: 1.0625,
  q4_0: 0.5625,
};

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * Parses a raw Hugging Face `config.json` into a normalized `ModelArchitecture`.
 * Handles:
 * - Multimodal wrappers (`text_config`)
 * - GQA (`num_key_value_heads`) with strict fallback to MHA (`num_attention_heads`)
 * - MQA (`multi_query: true` or `num_key_value_heads === 1`)
 * - DeepSeek MLA (`kv_lora_rank` + `qk_rope_head_dim`)
 * - MoE (`num_local_experts`, `n_routed_experts`, `num_experts`, `num_experts_per_tok`)
 */
export function parseHfConfigToArchitecture(
  rawConfig: HuggingFaceRawConfig
): ModelArchitecture {
  const cfg: HuggingFaceRawConfig =
    rawConfig.text_config &&
    (rawConfig.num_hidden_layers === undefined ||
      rawConfig.hidden_size === undefined)
      ? { ...rawConfig, ...rawConfig.text_config }
      : rawConfig;

  const modelType = cfg.model_type ?? rawConfig.model_type ?? "transformer";

  const numHiddenLayers =
    cfg.num_hidden_layers ?? cfg.n_layer ?? cfg.num_layers ?? 32;
  const hiddenSize = cfg.hidden_size ?? cfg.n_embd ?? cfg.d_model ?? 4096;
  const numAttentionHeads =
    cfg.num_attention_heads ?? cfg.n_head ?? cfg.num_heads ?? 32;

  const numKeyValueHeads =
    cfg.multi_query === true
      ? 1
      : (cfg.num_key_value_heads ??
        cfg.n_head_kv ??
        cfg.num_kv_heads ??
        numAttentionHeads);

  const headDim =
    cfg.head_dim ??
    cfg.kv_channels ??
    Math.max(1, Math.floor(hiddenSize / Math.max(1, numAttentionHeads)));

  const maxPositionEmbeddings =
    cfg.max_position_embeddings ??
    cfg.max_seq_len ??
    cfg.seq_length ??
    cfg.n_positions ??
    8192;

  const hasMla =
    typeof cfg.kv_lora_rank === "number" &&
    cfg.kv_lora_rank > 0 &&
    typeof cfg.qk_rope_head_dim === "number" &&
    cfg.qk_rope_head_dim > 0;

  let attentionType: AttentionMechanism = "mha";
  if (hasMla) {
    attentionType = "mla";
  } else if (numKeyValueHeads === 1 && numAttentionHeads > 1) {
    attentionType = "mqa";
  } else if (numKeyValueHeads < numAttentionHeads) {
    attentionType = "gqa";
  }

  const numExperts =
    cfg.num_local_experts ??
    cfg.n_routed_experts ??
    cfg.num_experts ??
    cfg.moe_num_experts;

  const numExpertsPerTok = cfg.num_experts_per_tok ?? cfg.moe_top_k;
  const isMoe = typeof numExperts === "number" && numExperts > 1;

  const arch: ModelArchitecture = {
    model_type: modelType,
    attention_type: attentionType,
    num_hidden_layers: numHiddenLayers,
    hidden_size: hiddenSize,
    num_attention_heads: numAttentionHeads,
    num_key_value_heads: numKeyValueHeads,
    head_dim: headDim,
    is_moe: isMoe,
    max_position_embeddings: maxPositionEmbeddings,
  };

  if (isMoe && typeof numExperts === "number") {
    arch.num_experts = numExperts;
    arch.num_experts_per_tok =
      typeof numExpertsPerTok === "number" && numExpertsPerTok > 0
        ? numExpertsPerTok
        : 2;
  }

  if (
    hasMla &&
    typeof cfg.kv_lora_rank === "number" &&
    typeof cfg.qk_rope_head_dim === "number"
  ) {
    arch.kv_lora_rank = cfg.kv_lora_rank;
    arch.qk_rope_head_dim = cfg.qk_rope_head_dim;
  }

  return arch;
}

/**
 * Estimates active parameters per token (in billions) for MoE architectures
 * when explicit active parameter metadata is absent.
 * Non-expert shared backbone (embeddings + attention + shared experts) accounts for ~12-18%
 * of total MoE parameters, while the remaining routed FFN pool scales by `top_k / num_experts`.
 */
export function estimateActiveParametersB(
  totalParametersB: number,
  arch: ModelArchitecture,
  sharedExpertsCount = 0
): number {
  if (!arch.is_moe || !arch.num_experts || arch.num_experts <= 1) {
    return round2(totalParametersB);
  }
  const topK = arch.num_experts_per_tok ?? 2;
  const sharedBackboneRatio = 0.12;
  const sharedBackboneB = totalParametersB * sharedBackboneRatio;
  const expertPoolB = totalParametersB * (1 - sharedBackboneRatio);
  const totalExpertUnits = arch.num_experts + Math.max(0, sharedExpertsCount);
  const activeExpertUnits = Math.min(
    totalExpertUnits,
    topK + Math.max(0, sharedExpertsCount)
  );
  const activeB =
    sharedBackboneB + expertPoolB * (activeExpertUnits / totalExpertUnits);
  return round2(Math.min(totalParametersB, Math.max(0.5, activeB)));
}

/**
 * Model weight memory footprint in Decimal Gigabytes (GB = 10^9 bytes),
 * matching GPU marketing specs and llama.cpp / Ollama memory reports.
 */
export function calculateWeightsGb(
  totalParametersB: number,
  quant: QuantizationCode
): number {
  const spec = QUANTIZATION_SPECS[quant];
  const bytes = (totalParametersB * 1e9 * spec.bits_per_weight) / 8;
  return round2(bytes / 1e9);
}

export function computeAllQuantFootprints(
  totalParametersB: number
): Record<QuantizationCode, number> {
  return {
    FP16: calculateWeightsGb(totalParametersB, "FP16"),
    Q8_0: calculateWeightsGb(totalParametersB, "Q8_0"),
    Q6_K: calculateWeightsGb(totalParametersB, "Q6_K"),
    Q5_K_M: calculateWeightsGb(totalParametersB, "Q5_K_M"),
    Q4_K_M: calculateWeightsGb(totalParametersB, "Q4_K_M"),
    IQ4_XS: calculateWeightsGb(totalParametersB, "IQ4_XS"),
    Q3_K_M: calculateWeightsGb(totalParametersB, "Q3_K_M"),
    IQ2_XXS: calculateWeightsGb(totalParametersB, "IQ2_XXS"),
  };
}

/**
 * Exact KV Cache memory calculation in GB:
 * - Standard MHA / GQA / MQA: 2 (K & V) * L * H_kv * D_h * Context * BytesPerElem
 * - DeepSeek MLA: L * (kv_lora_rank + qk_rope_head_dim) * Context * BytesPerElem
 */
export function calculateKvCacheGb(
  arch: ModelArchitecture,
  contextLength: number,
  kvPrecision: KvCachePrecision = "fp16"
): number {
  const bytesPerElem = KV_BYTES_PER_ELEMENT[kvPrecision];

  if (
    arch.attention_type === "mla" &&
    typeof arch.kv_lora_rank === "number" &&
    typeof arch.qk_rope_head_dim === "number"
  ) {
    const latentElementsPerTokenLayer =
      arch.kv_lora_rank + arch.qk_rope_head_dim;
    const totalBytes =
      arch.num_hidden_layers *
      latentElementsPerTokenLayer *
      contextLength *
      bytesPerElem;
    return round2(totalBytes / 1e9);
  }

  const kvElementsPerTokenLayer =
    2 * arch.num_key_value_heads * arch.head_dim;
  const totalBytes =
    arch.num_hidden_layers *
    kvElementsPerTokenLayer *
    contextLength *
    bytesPerElem;
  return round2(totalBytes / 1e9);
}

/**
 * Compute graph scratch buffers, CUDA/Metal context kernels, and activation overhead.
 */
export function calculateRuntimeOverheadGb(
  activeParametersB: number,
  contextLength: number
): number {
  const baseContextBufferGb = 0.45;
  const activationScaleGb = Math.min(2.2, activeParametersB * 0.018);
  const longContextScratchGb = (contextLength / 32768) * 0.14;
  return round2(baseContextBufferGb + activationScaleGb + longContextScratchGb);
}

export interface UsableHardwareMemory {
  defaultUsableGb: number;
  tunedUsableGb: number;
  macosSysctlCommand?: string;
}

/**
 * Computes realistic usable GPU memory:
 * - Dedicated GPUs: `vram_gb - os_overhead_gb`
 * - Apple Silicon: enforces macOS default `iogpu.wired_limit_mb` (~72-75% of Unified RAM)
 *   AND `vram_gb - os_overhead_gb` (minimum 4.5-12 GB reserved for macOS + WindowServer),
 *   plus computes safe `sysctl iogpu.wired_limit_mb` ceiling (~80-88%) for power users.
 * - Unified APUs (Strix Halo / DGX Spark): enforces BIOS UMA ratio and OS overhead.
 */
export function getUsableHardwareMemory(
  hardware: HardwareSpec
): UsableHardwareMemory {
  if (hardware.memory_type === "dedicated") {
    const usable = round2(
      Math.max(0, hardware.vram_gb - hardware.os_overhead_gb)
    );
    return {
      defaultUsableGb: usable,
      tunedUsableGb: usable,
    };
  }

  const defaultByRatio = hardware.vram_gb * hardware.gpu_alloc_ratio;
  const defaultByOsReserve = hardware.vram_gb - hardware.os_overhead_gb;
  const defaultUsableGb = round2(
    Math.max(0, Math.min(defaultByRatio, defaultByOsReserve))
  );

  if (hardware.category === "mobile_device") {
    // iOS jetsam & Android lmkd enforce hard per-app memory ceilings with no user sysctl override
    return {
      defaultUsableGb,
      tunedUsableGb: defaultUsableGb,
    };
  }

  if (hardware.category === "apple_silicon") {
    const maxSafeRatio =
      hardware.vram_gb >= 64 ? 0.88 : hardware.vram_gb >= 36 ? 0.85 : 0.8;
    const minMacOsHeadroomGb = Math.max(3.8, hardware.os_overhead_gb - 1.0);
    const tunedUsableGb = round2(
      Math.max(
        defaultUsableGb,
        Math.min(
          hardware.vram_gb * maxSafeRatio,
          hardware.vram_gb - minMacOsHeadroomGb
        )
      )
    );
    const wiredLimitMb = Math.floor(tunedUsableGb * 1024);
    return {
      defaultUsableGb,
      tunedUsableGb,
      macosSysctlCommand: `sudo sysctl iogpu.wired_limit_mb=${wiredLimitMb}`,
    };
  }

  // Non-Apple unified memory systems (e.g., AMD Strix Halo BIOS UMA allocation, DGX Spark)
  const tunedRatio = Math.max(hardware.gpu_alloc_ratio, 0.85);
  const tunedUsableGb = round2(
    Math.max(
      defaultUsableGb,
      Math.min(
        hardware.vram_gb * tunedRatio,
        hardware.vram_gb - hardware.os_overhead_gb
      )
    )
  );

  return {
    defaultUsableGb,
    tunedUsableGb,
  };
}

/**
 * Full physics-based evaluation of an (LLM, Hardware, Quantization, Context) tuple.
 */
export function evaluateCompatibility(
  model: LlmModelSpec,
  hardware: HardwareSpec,
  options: CalculationOptions = {}
): CompatibilityResult {
  const quant: QuantizationCode = options.quant ?? SEO_CONFIG.default_quant;
  const contextLength: number =
    options.context_length ?? SEO_CONFIG.default_context;
  const kvPrecision: KvCachePrecision = options.kv_cache_precision ?? "fp16";
  const systemRamBandwidthGbps = options.system_ram_bandwidth_gbps ?? 52;
  const availableSystemRamGb = options.available_system_ram_gb ?? 16;
  const isEn = options.locale === "en";

  const weightsGb =
    model.quant_footprints[quant] ??
    calculateWeightsGb(model.total_parameters_b, quant);
  const activeWeightsGb = calculateWeightsGb(model.active_parameters_b, quant);
  const kvCacheGb = calculateKvCacheGb(
    model.architecture,
    contextLength,
    kvPrecision
  );
  const runtimeOverheadGb = calculateRuntimeOverheadGb(
    model.active_parameters_b,
    contextLength
  );

  const totalRequiredGb = round2(weightsGb + kvCacheGb + runtimeOverheadGb);
  const usableMem = getUsableHardwareMemory(hardware);

  const notes: string[] = [];
  const totalLayers = model.architecture.num_hidden_layers;

  let executionMode: ExecutionMode = "full_gpu";
  let fitsInVram = false;
  let requiresMacosSysctlTweak = false;
  let gpuOffloadLayers = 0;
  let offloadedToRamGb = 0;
  let estimatedTokensPerSec = 0;
  let suggestedKvQuantFix: KvCachePrecision | undefined;

  // Per-token memory traffic = active weights + active KV cache attention scan (~50% avg fill during session)
  const effectiveBytesReadPerTokenGb = Math.max(
    0.15,
    activeWeightsGb + kvCacheGb * 0.5
  );

  // Check if quantizing KV cache to Q8_0 would rescue a near-miss when currently using FP16
  if (
    kvPrecision === "fp16" &&
    totalRequiredGb > usableMem.defaultUsableGb
  ) {
    const q8KvGb = calculateKvCacheGb(
      model.architecture,
      contextLength,
      "q8_0"
    );
    const totalWithQ8Kv = round2(weightsGb + q8KvGb + runtimeOverheadGb);
    if (totalWithQ8Kv <= usableMem.defaultUsableGb) {
      suggestedKvQuantFix = "q8_0";
    }
  }

  if (totalRequiredGb <= usableMem.defaultUsableGb) {
    // 1. Fits natively in default OS-allocated GPU VRAM
    fitsInVram = true;
    executionMode = "full_gpu";
    gpuOffloadLayers = totalLayers;
    estimatedTokensPerSec = round1(
      (hardware.bandwidth_gbps * hardware.efficiency_factor) /
        effectiveBytesReadPerTokenGb
    );

    if (model.architecture.is_moe) {
      notes.push(
        isEn
          ? `MoE architecture: ${weightsGb} GB resident in VRAM, while only ~${activeWeightsGb} GB (${model.active_parameters_b}B active experts) are read per generated token.`
          : `Architecture MoE : ${weightsGb} Go stockés en VRAM, mais seulement ~${activeWeightsGb} Go (${model.active_parameters_b}B actifs) lus par token.`
      );
    }
  } else if (
    hardware.memory_type === "unified" &&
    totalRequiredGb <= usableMem.tunedUsableGb
  ) {
    // 2. Fits on Unified Memory (Mac / APU) only after raising default GPU wired allocation limit
    fitsInVram = true;
    executionMode = "macos_wired_limit_tweak";
    requiresMacosSysctlTweak = hardware.category === "apple_silicon";
    gpuOffloadLayers = totalLayers;
    estimatedTokensPerSec = round1(
      (hardware.bandwidth_gbps * (hardware.efficiency_factor * 0.96)) /
        effectiveBytesReadPerTokenGb
    );

    if (hardware.category === "apple_silicon" && usableMem.macosSysctlCommand) {
      notes.push(
        isEn
          ? `Exceeds default macOS GPU wired limit (${usableMem.defaultUsableGb} GB), but fits 100% on Metal by raising the wired cap up to ${usableMem.tunedUsableGb} GB via: ${usableMem.macosSysctlCommand}`
          : `Dépasse la limite GPU macOS par défaut (${usableMem.defaultUsableGb} Go), mais tient en augmentant le plafond Metal jusqu'à ${usableMem.tunedUsableGb} Go via : ${usableMem.macosSysctlCommand}`
      );
    } else {
      notes.push(
        isEn
          ? `Requires raising BIOS UMA VRAM allocation above ${usableMem.defaultUsableGb} GB (up to ${usableMem.tunedUsableGb} GB).`
          : `Nécessite d'augmenter l'allocation VRAM UMA dans le BIOS au-delà de ${usableMem.defaultUsableGb} Go (jusqu'à ${usableMem.tunedUsableGb} Go).`
      );
    }
  } else if (hardware.memory_type === "dedicated") {
    // 3. Dedicated GPU overflow: evaluate partial CPU/System-RAM layer offload
    const deficitGb = round2(totalRequiredGb - usableMem.defaultUsableGb);
    const maxPracticalOffloadGb = Math.min(
      availableSystemRamGb,
      weightsGb * 0.45
    );

    if (
      deficitGb <= maxPracticalOffloadGb &&
      usableMem.defaultUsableGb > runtimeOverheadGb + kvCacheGb * 0.5
    ) {
      executionMode = "partial_cpu_offload";
      fitsInVram = false;
      offloadedToRamGb = deficitGb;

      const gpuFraction = Math.max(
        0.1,
        Math.min(0.95, (weightsGb - deficitGb) / Math.max(0.1, weightsGb))
      );
      gpuOffloadLayers = Math.max(
        1,
        Math.min(totalLayers - 1, Math.floor(totalLayers * gpuFraction))
      );

      const gpuBytesPerTokenGb = effectiveBytesReadPerTokenGb * gpuFraction;
      const cpuBytesPerTokenGb =
        effectiveBytesReadPerTokenGb * (1 - gpuFraction);

      const gpuTimeSec =
        gpuBytesPerTokenGb /
        (hardware.bandwidth_gbps * hardware.efficiency_factor);
      const cpuTimeSec =
        cpuBytesPerTokenGb / (systemRamBandwidthGbps * 0.65);
      const pcieSyncOverheadSec = 0.0035;

      estimatedTokensPerSec = round1(
        1 / (gpuTimeSec + cpuTimeSec + pcieSyncOverheadSec)
      );

      notes.push(
        isEn
          ? `VRAM overflow by ${deficitGb} GB: partial layer offload possible (${gpuOffloadLayers}/${totalLayers} layers on GPU, remainder on DDR4/DDR5 system RAM with heavy PCIe/RAM bottleneck).`
          : `Débordement mémoire de ${deficitGb} Go : une partie du modèle déborde sur la RAM normale, ce qui ralentit fortement les réponses.`
      );
    } else {
      executionMode = "insufficient_memory";
      fitsInVram = false;
      gpuOffloadLayers = 0;
      offloadedToRamGb = deficitGb;
      estimatedTokensPerSec = 0;
      notes.push(
        isEn
          ? `Insufficient VRAM: short by ${deficitGb} GB compared to ${usableMem.defaultUsableGb} GB usable on this device.`
          : `Mémoire insuffisante : il manque ${deficitGb} Go par rapport aux ${usableMem.defaultUsableGb} Go disponibles sur cet appareil.`
      );
    }
  } else {
    // 4. Unified memory system exceeding total safe unified ceiling -> SSD swap thrashing
    const deficitGb = round2(totalRequiredGb - usableMem.tunedUsableGb);
    executionMode = "insufficient_memory";
    fitsInVram = false;
    gpuOffloadLayers = 0;
    offloadedToRamGb = deficitGb;
    estimatedTokensPerSec = 0;
    notes.push(
      isEn
        ? `Insufficient unified memory: short by ${deficitGb} GB compared to ${usableMem.tunedUsableGb} GB usable on this device.`
        : `Mémoire insuffisante : il manque ${deficitGb} Go par rapport aux ${usableMem.tunedUsableGb} Go utilisables sur cet appareil.`
    );
  }

  if (suggestedKvQuantFix) {
    notes.push(
      isEn
        ? `Tip: switching to "Coding & Long Docs" (Q8_0 memory compression) lets this AI fit 100% on your device!`
        : `Astuce : passer en profil « Longs documents & Code » (compression mémoire Q8_0) permet de faire rentrer cette IA à 100 % sur votre appareil !`
    );
  }

  let status: CompatibilityStatus = "incompatible";
  if (executionMode === "insufficient_memory") {
    status = "incompatible";
  } else if (
    executionMode === "full_gpu" &&
    estimatedTokensPerSec >= 25
  ) {
    status = "optimal";
  } else if (
    (executionMode === "full_gpu" ||
      executionMode === "macos_wired_limit_tweak") &&
    estimatedTokensPerSec >= 10
  ) {
    status = "playable";
  } else {
    status = "slow";
  }

  const effectiveCeilingGb =
    executionMode === "macos_wired_limit_tweak"
      ? usableMem.tunedUsableGb
      : usableMem.defaultUsableGb;

  const vramUtilizationPct =
    effectiveCeilingGb > 0
      ? round1((totalRequiredGb / effectiveCeilingGb) * 100)
      : 999;

  const vramDeficitGb = round2(
    Math.max(0, totalRequiredGb - usableMem.defaultUsableGb)
  );

  const result: CompatibilityResult = {
    model_slug: model.slug,
    hardware_slug: hardware.slug,
    quant,
    kv_cache_precision: kvPrecision,
    context_length: contextLength,
    status,
    execution_mode: executionMode,
    fits_in_vram: fitsInVram,
    requires_macos_sysctl_tweak: requiresMacosSysctlTweak,
    gpu_offload_layers: gpuOffloadLayers,
    total_layers: totalLayers,
    offloaded_to_ram_gb: offloadedToRamGb,
    estimated_tokens_per_sec: estimatedTokensPerSec,
    memory: {
      weights_gb: weightsGb,
      kv_cache_gb: kvCacheGb,
      runtime_overhead_gb: runtimeOverheadGb,
      total_required_gb: totalRequiredGb,
      usable_vram_default_gb: usableMem.defaultUsableGb,
      usable_vram_tuned_gb: usableMem.tunedUsableGb,
      vram_utilization_pct: vramUtilizationPct,
      vram_deficit_gb: vramDeficitGb,
    },
    notes,
  };

  if (requiresMacosSysctlTweak && usableMem.macosSysctlCommand) {
    result.macos_sysctl_command = usableMem.macosSysctlCommand;
  }
  if (suggestedKvQuantFix) {
    result.suggested_kv_quant_fix = suggestedKvQuantFix;
  }

  return result;
}

/**
 * Finds the best quantization for a given (model, hardware, context) that achieves full GPU execution,
 * preferring higher precision up to Q4_K_M / Q8_0 when plenty of VRAM headroom exists.
 */
export function findRecommendedQuantization(
  model: LlmModelSpec,
  hardware: HardwareSpec,
  contextLength = SEO_CONFIG.default_context
): { bestQuant: QuantizationCode; evaluation: CompatibilityResult } {
  const preferredOrder: QuantizationCode[] = [
    "Q8_0",
    "Q6_K",
    "Q5_K_M",
    "Q4_K_M",
    "IQ4_XS",
    "Q3_K_M",
    "IQ2_XXS",
  ];

  for (const quant of preferredOrder) {
    if (
      model.total_parameters_b <
      QUANTIZATION_SPECS[quant].recommended_min_params_b
    ) {
      continue;
    }
    const evaluation = evaluateCompatibility(model, hardware, {
      quant,
      context_length: contextLength,
    });
    if (
      evaluation.execution_mode === "full_gpu" &&
      evaluation.estimated_tokens_per_sec >= 18
    ) {
      return { bestQuant: quant, evaluation };
    }
  }

  // Fallback to default Q4_K_M evaluation so caller sees exact deficit or partial offload metrics
  const fallbackEval = evaluateCompatibility(model, hardware, {
    quant: "Q4_K_M",
    context_length: contextLength,
  });
  return { bestQuant: "Q4_K_M", evaluation: fallbackEval };
}

/**
 * Finds the cheapest compatible hardware upgrade from the catalog that runs the model
 * in `optimal` or `playable` full_gpu mode at the requested quantization & context.
 */
export function findCheapestCompatibleHardware(
  model: LlmModelSpec,
  hardwareCatalog: readonly HardwareSpec[],
  options: CalculationOptions = {}
): { hardware: HardwareSpec; result: CompatibilityResult } | null {
  const candidates: Array<{
    hardware: HardwareSpec;
    result: CompatibilityResult;
  }> = [];

  for (const hw of hardwareCatalog) {
    if (hw.category === "cpu_only" || hw.category === "mobile_device") {
      continue;
    }
    const res = evaluateCompatibility(model, hw, options);
    if (
      res.execution_mode === "full_gpu" &&
      (res.status === "optimal" || res.status === "playable")
    ) {
      candidates.push({ hardware: hw, result: res });
    }
  }

  if (candidates.length === 0) {
    return null;
  }

  candidates.sort((a, b) => {
    if (a.hardware.approx_price_usd !== b.hardware.approx_price_usd) {
      return a.hardware.approx_price_usd - b.hardware.approx_price_usd;
    }
    return a.hardware.popularity_rank - b.hardware.popularity_rank;
  });

  return candidates[0] ?? null;
}

export interface CrossPagePair {
  model: LlmModelSpec;
  hardware: HardwareSpec;
  priorityScore: number;
}

/**
 * Selects the top `maxPages` (default `MAX_CROSS_PAGES = 800`) model × hardware pairs
 * sorted by combined search demand to avoid thin-content dilution on a new domain.
 */
export function selectTopCrossPages(
  models: readonly LlmModelSpec[],
  hardwareCatalog: readonly HardwareSpec[],
  maxPages: number = MAX_CROSS_PAGES
): CrossPagePair[] {
  const totalHw = Math.max(hardwareCatalog.length, 60);
  const pairs: CrossPagePair[] = [];

  for (const model of models) {
    for (const hardware of hardwareCatalog) {
      const hwWeight = Math.max(
        1,
        totalHw + 1 - Math.min(totalHw, hardware.popularity_rank)
      );
      const priorityScore = model.popularity_score * Math.sqrt(hwWeight);
      pairs.push({ model, hardware, priorityScore });
    }
  }

  pairs.sort((a, b) => b.priorityScore - a.priorityScore);
  return pairs.slice(0, Math.max(0, maxPages));
}
