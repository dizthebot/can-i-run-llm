export type HardwareVendor = "nvidia" | "amd" | "apple" | "intel" | "mobile";

export type HardwareCategory =
  | "consumer_gpu"
  | "workstation_gpu"
  | "apple_silicon"
  | "unified_apu"
  | "cpu_only"
  | "mobile_device";

export type MemoryArchitecture = "dedicated" | "unified";

export interface HardwareSpec {
  slug: string;
  name: string;
  vendor: HardwareVendor;
  category: HardwareCategory;
  memory_type: MemoryArchitecture;
  /** Total physical VRAM (dedicated) or Total Unified RAM (Apple Silicon / APU) in GB */
  vram_gb: number;
  /** Peak memory bandwidth in GB/s */
  bandwidth_gbps: number;
  /**
   * Default OS-allowed GPU memory allocation ratio (0.0 - 1.0).
   * - Dedicated GPUs: 1.0 (minus os_overhead_gb)
   * - Apple Silicon macOS default iogpu.wired_limit_mb: ~0.72 to 0.75
   * - Unified APUs (UMA BIOS allocation): ~0.75
   */
  gpu_alloc_ratio: number;
  /** Minimum memory reserved by OS, display server, Metal/CUDA context in GB */
  os_overhead_gb: number;
  /** Real-world memory bandwidth utilization factor (0.55 - 0.75) during token generation */
  efficiency_factor: number;
  /** 1 = most searched hardware, 60 = least searched (drives MAX_CROSS_PAGES = 800 selection) */
  popularity_rank: number;
  /** Approximate street/MSRP price in USD for upgrade cost-effectiveness sorting */
  approx_price_usd: number;
  /** Exact search query for hardware affiliate links */
  affiliate_query: string;
}

export type QuantizationCode =
  | "FP16"
  | "Q8_0"
  | "Q6_K"
  | "Q5_K_M"
  | "Q4_K_M"
  | "IQ4_XS"
  | "Q3_K_M"
  | "IQ2_XXS";

export type SiteLocale = "fr" | "en";

export type KvCachePrecision = "fp16" | "q8_0" | "q4_0";

export interface QuantizationSpec {
  code: QuantizationCode;
  label: string;
  /** Effective bits per parameter including GGUF super-block scale & min metadata */
  bits_per_weight: number;
  quality_label: string;
  quality_label_en: string;
  ollama_tag_suffix: string;
  gguf_file_Hint: string;
  recommended_min_params_b: number;
}

export type AttentionMechanism = "mha" | "gqa" | "mqa" | "mla";

export interface ModelArchitecture {
  model_type: string;
  attention_type: AttentionMechanism;
  num_hidden_layers: number;
  hidden_size: number;
  num_attention_heads: number;
  num_key_value_heads: number;
  head_dim: number;
  is_moe: boolean;
  num_experts?: number;
  num_experts_per_tok?: number;
  /** DeepSeek Multi-head Latent Attention compressed KV rank */
  kv_lora_rank?: number;
  /** DeepSeek MLA decoupled RoPE dimension */
  qk_rope_head_dim?: number;
  max_position_embeddings: number;
}

export interface QuantFootprint {
  quant: QuantizationCode;
  weights_gb: number;
}

export interface LlmModelSpec {
  slug: string;
  hf_repo_id: string;
  name: string;
  family: string;
  creator: string;
  license: string;
  /** Total parameters loaded into VRAM in billions (all experts for MoE) */
  total_parameters_b: number;
  /** Active parameters read per token in billions (equals total_parameters_b for dense models) */
  active_parameters_b: number;
  default_context_length: number;
  ollama_model?: string;
  gguf_repo_id?: string;
  downloads_30d: number;
  likes: number;
  /** Composite popularity index used for programmatic SEO prioritization */
  popularity_score: number;
  architecture: ModelArchitecture;
  quant_footprints: Record<QuantizationCode, number>;
  updated_at: string;
}

/**
 * Raw Hugging Face config.json structure (supports dense, GQA, MQA, MoE, DeepSeek MLA,
 * and multimodal wrappers that nest LLM parameters under `text_config`).
 */
export interface HuggingFaceRawConfig {
  model_type?: string;
  architectures?: string[];
  hidden_size?: number;
  n_embd?: number;
  d_model?: number;
  num_hidden_layers?: number;
  n_layer?: number;
  num_layers?: number;
  num_attention_heads?: number;
  n_head?: number;
  num_heads?: number;
  num_key_value_heads?: number;
  n_head_kv?: number;
  num_kv_heads?: number;
  multi_query?: boolean;
  head_dim?: number;
  kv_channels?: number;
  max_position_embeddings?: number;
  n_positions?: number;
  seq_length?: number;
  max_seq_len?: number;
  // MoE fields (Mixtral, Qwen2/3-MoE, DeepSeek, DBRX, Arctic, Granite-MoE)
  num_local_experts?: number;
  num_experts?: number;
  n_routed_experts?: number;
  moe_num_experts?: number;
  num_experts_per_tok?: number;
  moe_top_k?: number;
  n_shared_experts?: number;
  intermediate_size?: number;
  moe_intermediate_size?: number;
  // DeepSeek MLA fields
  kv_lora_rank?: number;
  qk_rope_head_dim?: number;
  // Multimodal VLM nested text config (Gemma-3, Llama-3.2-Vision, Qwen2.5-VL, Mistral-Small-3.1)
  text_config?: HuggingFaceRawConfig;
}

export type CompatibilityStatus =
  | "optimal"
  | "playable"
  | "slow"
  | "incompatible";

export type ExecutionMode =
  | "full_gpu"
  | "macos_wired_limit_tweak"
  | "partial_cpu_offload"
  | "insufficient_memory";

export interface CalculationOptions {
  quant?: QuantizationCode;
  context_length?: number;
  kv_cache_precision?: KvCachePrecision;
  /** Assumed host DDR4/DDR5 RAM bandwidth in GB/s for desktop GPU partial offload (default 52 GB/s) */
  system_ram_bandwidth_gbps?: number;
  /** Assumed available free host RAM in GB for partial CPU offload on dedicated GPUs (default 16 GB) */
  available_system_ram_gb?: number;
  /** Output language for diagnostic physics notes (default "fr") */
  locale?: SiteLocale;
}

export interface MemoryBreakdown {
  weights_gb: number;
  kv_cache_gb: number;
  runtime_overhead_gb: number;
  total_required_gb: number;
  usable_vram_default_gb: number;
  usable_vram_tuned_gb: number;
  vram_utilization_pct: number;
  vram_deficit_gb: number;
}

export interface CompatibilityResult {
  model_slug: string;
  hardware_slug: string;
  quant: QuantizationCode;
  kv_cache_precision: KvCachePrecision;
  context_length: number;
  status: CompatibilityStatus;
  execution_mode: ExecutionMode;
  fits_in_vram: boolean;
  requires_macos_sysctl_tweak: boolean;
  macos_sysctl_command?: string;
  suggested_kv_quant_fix?: KvCachePrecision;
  gpu_offload_layers: number;
  total_layers: number;
  offloaded_to_ram_gb: number;
  estimated_tokens_per_sec: number;
  memory: MemoryBreakdown;
  notes: string[];
}

export interface ProgrammaticSeoConfig {
  max_cross_pages: number;
  default_quant: QuantizationCode;
  default_context: number;
  site_url: string;
}
