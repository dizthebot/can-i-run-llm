import type {
  CompatibilityResult,
  CompatibilityStatus,
  HardwareSpec,
  LlmModelSpec,
} from "../types/index.js";
import { findCheapestCompatibleHardware } from "./calculator.js";

export interface RuntimeCommands {
  ollamaCommand: string;
  llamaCppCommand: string;
  preRunSysctlCommand?: string;
}

export interface PartnerIds {
  runpodRef: string;
  runpodTemplateId: string;
  amazonTag: string;
  amazonDomain?: string;
}

export interface CloudGpuTier {
  name: string;
  vramGb: number;
  pricePerHourUsd: string;
}

export interface HardwareAffiliateOffer {
  title: string;
  subtitle: string;
  priceEstimateUsd: number;
  estimatedTokPerSec?: number;
  url: string;
  ctaLabel: string;
}

export interface MonetizationPlan {
  mode: "rescue_overflow" | "pro_local_setup";
  headline: string;
  diagnosis: string;
  cloudGpu: CloudGpuTier;
  runpodUrl: string;
  runpodCtaLabel: string;
  hardwareOffer: HardwareAffiliateOffer;
}

export const DEFAULT_PARTNER_IDS: PartnerIds = {
  runpodRef: "canirunllm",
  runpodTemplateId: "runpod-ollama-vllm",
  amazonTag: "canirunllm-20",
};

export function buildCrossPairSlug(
  modelSlug: string,
  hardwareSlug: string
): string {
  return `${modelSlug}-on-${hardwareSlug}`;
}

export function getStatusPresentation(status: CompatibilityStatus): {
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
} {
  switch (status) {
    case "optimal":
      return {
        label: "Optimal (100% GPU)",
        shortLabel: "Optimal",
        badgeClass:
          "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40",
        dotClass: "bg-emerald-400",
      };
    case "playable":
      return {
        label: "Fluide / Jouable",
        shortLabel: "Jouable",
        badgeClass:
          "bg-amber-500/15 text-amber-300 border border-amber-500/40",
        dotClass: "bg-amber-400",
      };
    case "slow":
      return {
        label: "Lent (Offload RAM)",
        shortLabel: "Offload Lent",
        badgeClass: "bg-rose-500/15 text-rose-300 border border-rose-500/40",
        dotClass: "bg-rose-400",
      };
    case "incompatible":
      return {
        label: "VRAM Insuffisante",
        shortLabel: "Incompatible",
        badgeClass: "bg-red-500/15 text-red-300 border border-red-500/40",
        dotClass: "bg-red-500",
      };
  }
}

/**
 * Generates copy-pasteable `ollama` and `llama-cli` (`llama.cpp`) commands
 * tailored to the exact quantization, context size, KV-cache precision, and layer offload.
 */
export function generateRuntimeCommands(
  model: LlmModelSpec,
  result: CompatibilityResult
): RuntimeCommands {
  const ggufRepo =
    model.gguf_repo_id ??
    `bartowski/${model.hf_repo_id.split("/")[1] ?? model.slug}-GGUF`;

  const envPrefixes: string[] = [];
  if (result.context_length !== 4096) {
    envPrefixes.push(`OLLAMA_CONTEXT_LENGTH=${result.context_length}`);
  }
  if (result.kv_cache_precision !== "fp16") {
    envPrefixes.push(
      "OLLAMA_FLASH_ATTENTION=1",
      `OLLAMA_KV_CACHE_TYPE=${result.kv_cache_precision}`
    );
  }

  const envString = envPrefixes.length > 0 ? `${envPrefixes.join(" ")} ` : "";

  const ollamaTarget =
    model.ollama_model && result.quant === "Q4_K_M"
      ? model.ollama_model
      : `hf.co/${ggufRepo}:${result.quant}`;

  const ollamaCommand = `${envString}ollama run ${ollamaTarget}`;

  const nglValue =
    result.execution_mode === "full_gpu" ||
    result.execution_mode === "macos_wired_limit_tweak"
      ? 99
      : result.execution_mode === "partial_cpu_offload"
        ? result.gpu_offload_layers
        : 0;

  const kvFlags =
    result.kv_cache_precision !== "fp16"
      ? ` -ctk ${result.kv_cache_precision} -ctv ${result.kv_cache_precision}`
      : "";

  const llamaCppCommand = `llama-cli -hf ${ggufRepo}:${result.quant} -c ${result.context_length} -ngl ${nglValue} -fa on${kvFlags} -cnv`;

  const out: RuntimeCommands = {
    ollamaCommand,
    llamaCppCommand,
  };

  if (result.requires_macos_sysctl_tweak && result.macos_sysctl_command) {
    out.preRunSysctlCommand = result.macos_sysctl_command;
  }

  return out;
}

export function selectCloudGpuTier(requiredVramGb: number): CloudGpuTier {
  if (requiredVramGb <= 22.5) {
    return {
      name: "NVIDIA RTX 4090 24GB Cloud",
      vramGb: 24,
      pricePerHourUsd: "0.34",
    };
  }
  if (requiredVramGb <= 46.5) {
    return {
      name: "NVIDIA A40 / L40S 48GB Cloud",
      vramGb: 48,
      pricePerHourUsd: "0.44",
    };
  }
  if (requiredVramGb <= 78) {
    return {
      name: "NVIDIA A100 80GB SXM Cloud",
      vramGb: 80,
      pricePerHourUsd: "1.19",
    };
  }
  if (requiredVramGb <= 156) {
    return {
      name: "2× NVIDIA A100 80GB (160GB VRAM)",
      vramGb: 160,
      pricePerHourUsd: "2.38",
    };
  }
  return {
    name: "Cluster 8× NVIDIA H200 (1128GB VRAM)",
    vramGb: 1128,
    pricePerHourUsd: "19.90",
  };
}

export function resolveAmazonHost(
  amazonTag: string,
  explicitDomain?: string
): string {
  const cleaned = explicitDomain
    ?.trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/.*$/, "");
  if (cleaned && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(cleaned)) {
    return cleaned.startsWith("www.") ? cleaned : `www.${cleaned}`;
  }
  const tag = amazonTag.trim().toLowerCase();
  if (tag.endsWith("-21")) return "www.amazon.fr";
  if (tag.endsWith("-03")) return "www.amazon.de";
  if (tag.endsWith("-22")) return "www.amazon.ca";
  return "www.amazon.com";
}

export function buildAmazonAffiliateUrl(
  searchQuery: string,
  amazonTag: string,
  amazonDomain?: string
): string {
  const host = resolveAmazonHost(amazonTag, amazonDomain);
  const raw = `https://${host}/s?k=${encodeURIComponent(searchQuery)}&tag=${encodeURIComponent(amazonTag)}`;
  return new URL(raw).toString();
}

export function buildRunpodAffiliateUrl(partners: PartnerIds): string {
  const raw = `https://www.runpod.io/console/deploy?ref=${encodeURIComponent(partners.runpodRef)}&template=${encodeURIComponent(partners.runpodTemplateId)}`;
  return new URL(raw).toString();
}

/**
 * Computes context-sensitive monetization offers:
 * - When VRAM is insufficient or execution is bottlenecked (`slow` / `incompatible`),
 *   offers immediate 1-click Cloud GPU deployment + cheapest compatible local GPU/Mac upgrade.
 * - When compatible locally, offers fast NVMe Gen4/Thunderbolt model-storage hardware + cloud burst option.
 */
export function buildMonetizationPlan(
  model: LlmModelSpec,
  hardware: HardwareSpec,
  result: CompatibilityResult,
  hardwareCatalog: readonly HardwareSpec[],
  partners: PartnerIds = DEFAULT_PARTNER_IDS
): MonetizationPlan {
  const cloudGpu = selectCloudGpuTier(result.memory.total_required_gb);
  const runpodUrl = buildRunpodAffiliateUrl(partners);

  const needsRescue =
    !result.fits_in_vram ||
    result.status === "incompatible" ||
    result.status === "slow";

  if (needsRescue) {
    const cheapestUpgrade = findCheapestCompatibleHardware(
      model,
      hardwareCatalog,
      {
        quant: result.quant,
        context_length: result.context_length,
        kv_cache_precision: result.kv_cache_precision,
      }
    );

    const deficitText =
      result.memory.vram_deficit_gb > 0
        ? `Il manque ${result.memory.vram_deficit_gb} Go de VRAM sur ${hardware.name}.`
        : `La bande passante mémoire limite ${model.name} à ${result.estimated_tokens_per_sec} tok/s.`;

    const hardwareOffer: HardwareAffiliateOffer = cheapestUpgrade
      ? {
          title: cheapestUpgrade.hardware.name,
          subtitle: `Matériel local le plus abordable faisant tourner ${model.name} (${result.quant}) à 100 % en VRAM (~${cheapestUpgrade.result.estimated_tokens_per_sec} tok/s).`,
          priceEstimateUsd: cheapestUpgrade.hardware.approx_price_usd,
          estimatedTokPerSec:
            cheapestUpgrade.result.estimated_tokens_per_sec,
          url: buildAmazonAffiliateUrl(
            cheapestUpgrade.hardware.affiliate_query,
            partners.amazonTag,
            partners.amazonDomain
          ),
          ctaLabel: `Voir ${cheapestUpgrade.hardware.name} (~$${cheapestUpgrade.hardware.approx_price_usd})`,
        }
      : {
          title: "Apple Mac Studio Ultra 256GB / Serveur Multi-GPU",
          subtitle: `Modèle géant (${result.memory.total_required_gb} Go requis) dépassant les cartes grand public mono-GPU.`,
          priceEstimateUsd: 5599,
          url: buildAmazonAffiliateUrl(
            "Apple Mac Studio Ultra 192GB 256GB",
            partners.amazonTag,
            partners.amazonDomain
          ),
          ctaLabel: "Voir stations locales haute capacité",
        };

    return {
      mode: "rescue_overflow",
      headline: `Débordement VRAM détecté (${result.memory.total_required_gb} Go requis vs ${result.memory.usable_vram_default_gb} Go disponibles)`,
      diagnosis: `${deficitText} Évitez le swap disque ou le ralentissement PCIe en déployant une instance GPU Cloud à l'heure ou en passant au palier matériel supérieur.`,
      cloudGpu,
      runpodUrl,
      runpodCtaLabel: `Lancer sur ${cloudGpu.name} ($${cloudGpu.pricePerHourUsd}/h)`,
      hardwareOffer,
    };
  }

  // Compatible locally -> non-intrusive storage / workstation optimization offer
  const isApple = hardware.vendor === "apple";
  const storageQuery = isApple
    ? "Thunderbolt 4 NVMe SSD 2TB External Enclosure"
    : "Samsung 990 PRO 2TB PCIe 4.0 NVMe M.2 SSD";

  return {
    mode: "pro_local_setup",
    headline: `${hardware.name} exécute ${model.name} nativement à ~${result.estimated_tokens_per_sec} tok/s`,
    diagnosis: `Les ${result.memory.weights_gb} Go de poids GGUF doivent être chargés depuis votre SSD à chaque démarrage à froid. Un SSD NVMe Gen4 (7 450 Mo/s) réduit le chargement initial à moins de 2 secondes.`,
    cloudGpu,
    runpodUrl,
    runpodCtaLabel: `Besoin de batch API ? Déployer sur ${cloudGpu.name} ($${cloudGpu.pricePerHourUsd}/h)`,
    hardwareOffer: {
      title: isApple
        ? "SSD Externe NVMe Thunderbolt 2 To (3 800 Mo/s)"
        : "SSD NVMe PCIe 4.0 2 To (7 450 Mo/s)",
      subtitle: `Idéal pour stocker plusieurs quantizations GGUF (${model.name}, Qwen, Llama, DeepSeek) sans saturer votre disque système.`,
      priceEstimateUsd: 159,
      url: buildAmazonAffiliateUrl(
        storageQuery,
        partners.amazonTag,
        partners.amazonDomain
      ),
      ctaLabel: "Optimiser le stockage GGUF (~$159)",
    },
  };
}
