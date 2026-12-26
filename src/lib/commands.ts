import type {
  CompatibilityResult,
  CompatibilityStatus,
  HardwareSpec,
  LlmModelSpec,
  SiteLocale,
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
  runpodRef: "rxs6yigy",
  runpodTemplateId: "runpod-ollama-vllm",
  amazonTag: "jybze-21",
};

export function buildCrossPairSlug(
  modelSlug: string,
  hardwareSlug: string
): string {
  return `${modelSlug}-on-${hardwareSlug}`;
}

export function tokToWordsPerSec(tokPerSec: number): number {
  if (tokPerSec <= 0) return 0;
  return Math.max(1, Math.round(tokPerSec * 0.75));
}

export function getStatusPresentation(
  status: CompatibilityStatus,
  locale: SiteLocale = "fr"
): {
  label: string;
  shortLabel: string;
  badgeClass: string;
  dotClass: string;
} {
  const isEn = locale === "en";
  switch (status) {
    case "optimal":
      return {
        label: isEn ? "Ultra-Smooth" : "Ultra-fluide",
        shortLabel: isEn ? "Ultra-Smooth" : "Ultra-fluide",
        badgeClass:
          "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40",
        dotClass: "bg-emerald-400",
      };
    case "playable":
      return {
        label: isEn ? "Smooth / Comfortable" : "Fluide / Confortable",
        shortLabel: isEn ? "Playable" : "Fluide",
        badgeClass:
          "bg-amber-500/15 text-amber-300 border border-amber-500/40",
        dotClass: "bg-amber-400",
      };
    case "slow":
      return {
        label: isEn ? "Slow (Low Memory)" : "Lent (Mémoire juste)",
        shortLabel: isEn ? "Slow" : "Lent",
        badgeClass: "bg-rose-500/15 text-rose-300 border border-rose-500/40",
        dotClass: "bg-rose-400",
      };
    case "incompatible":
      return {
        label: isEn ? "Too Heavy for Device" : "Trop lourd en local",
        shortLabel: isEn ? "Too heavy" : "Trop lourd",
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
 * Computes beginner-friendly, context-sensitive Cloud & Hardware recommendations.
 */
export function buildMonetizationPlan(
  model: LlmModelSpec,
  hardware: HardwareSpec,
  result: CompatibilityResult,
  hardwareCatalog: readonly HardwareSpec[],
  partners: PartnerIds = DEFAULT_PARTNER_IDS,
  locale: SiteLocale = "fr"
): MonetizationPlan {
  const isEn = locale === "en";
  const isMobile = hardware.category === "mobile_device";
  const cloudGpu = selectCloudGpuTier(result.memory.total_required_gb);
  const runpodUrl = buildRunpodAffiliateUrl(partners);
  const wordsPerSec = tokToWordsPerSec(result.estimated_tokens_per_sec);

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

    const upgradeWordsPerSec = cheapestUpgrade
      ? tokToWordsPerSec(cheapestUpgrade.result.estimated_tokens_per_sec)
      : 0;

    const deficitText = isMobile
      ? isEn
        ? `Large AI models like ${model.name} (${result.memory.total_required_gb} GB) exceed smartphone app memory limits (${result.memory.usable_vram_default_gb} GB usable).`
        : `Les grandes IA comme ${model.name} (${result.memory.total_required_gb} Go) dépassent la mémoire autorisée sur un téléphone (${result.memory.usable_vram_default_gb} Go utilisables).`
      : result.memory.vram_deficit_gb > 0
        ? isEn
          ? `Your device is short by ${result.memory.vram_deficit_gb} GB of memory to run ${model.name} smoothly.`
          : `Il manque ${result.memory.vram_deficit_gb} Go de mémoire sur ${hardware.name} pour lancer ${model.name} confortablement.`
        : isEn
          ? `${hardware.name} runs ${model.name} too slowly (~${wordsPerSec} words/sec).`
          : `${hardware.name} fait tourner ${model.name} trop lentement (~${wordsPerSec} mots/sec).`;

    const hardwareOffer: HardwareAffiliateOffer = cheapestUpgrade
      ? {
          title: cheapestUpgrade.hardware.name,
          subtitle: isEn
            ? `Most affordable home machine able to run ${model.name} locally with full speed (~${upgradeWordsPerSec} words/sec).`
            : `Le matériel le plus abordable pour faire tourner ${model.name} chez vous en toute fluidité (~${upgradeWordsPerSec} mots/sec).`,
          priceEstimateUsd: cheapestUpgrade.hardware.approx_price_usd,
          estimatedTokPerSec:
            cheapestUpgrade.result.estimated_tokens_per_sec,
          url: buildAmazonAffiliateUrl(
            cheapestUpgrade.hardware.affiliate_query,
            partners.amazonTag,
            partners.amazonDomain
          ),
          ctaLabel: isEn
            ? `See ${cheapestUpgrade.hardware.name} on Amazon (~$${cheapestUpgrade.hardware.approx_price_usd})`
            : `Voir ${cheapestUpgrade.hardware.name} sur Amazon (~$${cheapestUpgrade.hardware.approx_price_usd})`,
        }
      : {
          title: isEn
            ? "Apple Mac Studio Ultra (192GB–256GB)"
            : "Apple Mac Studio Ultra (192 Go – 256 Go)",
          subtitle: isEn
            ? `Giant AI model (${result.memory.total_required_gb} GB) requiring a high-memory workstation.`
            : `IA géante (${result.memory.total_required_gb} Go) nécessitant une station haute mémoire.`,
          priceEstimateUsd: 5599,
          url: buildAmazonAffiliateUrl(
            "Apple Mac Studio Ultra 192GB 256GB",
            partners.amazonTag,
            partners.amazonDomain
          ),
          ctaLabel: isEn
            ? "Explore high-memory workstations on Amazon"
            : "Voir les stations haute mémoire sur Amazon",
        };

    return {
      mode: "rescue_overflow",
      headline: isEn
        ? `Your device lacks memory for this AI (${result.memory.total_required_gb} GB needed vs ${result.memory.usable_vram_default_gb} GB available)`
        : `Votre appareil manque de mémoire pour cette IA (${result.memory.total_required_gb} Go requis pour ${result.memory.usable_vram_default_gb} Go disponibles)`,
      diagnosis: isEn
        ? `${deficitText} You can either use it online right now in your browser (nothing heavy to install, even from a phone), or check compatible home hardware.`
        : `${deficitText} Vous pouvez soit l'utiliser tout de suite en ligne dans votre navigateur (sans rien installer, même sur mobile), soit voir le matériel compatible pour la maison.`,
      cloudGpu,
      runpodUrl,
      runpodCtaLabel: isEn
        ? `☁️ Use this AI online now ($${cloudGpu.pricePerHourUsd}/hr)`
        : `☁️ Utiliser cette IA en ligne maintenant ($${cloudGpu.pricePerHourUsd}/h)`,
      hardwareOffer,
    };
  }

  // Compatible locally -> offer smart home mini-PC (if on mobile) or fast SSD storage (if on PC/Mac)
  if (isMobile) {
    return {
      mode: "pro_local_setup",
      headline: isEn
        ? `Great news: ${model.name} can run offline on your phone (~${wordsPerSec} words/sec)`
        : `Bonne nouvelle : ${model.name} peut tourner hors-ligne sur votre téléphone (~${wordsPerSec} mots/sec)`,
      diagnosis: isEn
        ? `Install the free PocketPal AI app to chat offline! Want to run 10× smarter AI models (14B–32B) silently at home without draining your phone battery?`
        : `Utilisez l'appli gratuite PocketPal AI pour discuter hors-ligne ! Et si vous voulez faire tourner des IA 10× plus puissantes à la maison sans vider votre batterie :`,
      cloudGpu,
      runpodUrl,
      runpodCtaLabel: isEn
        ? `☁️ Run big AI models in mobile browser ($${cloudGpu.pricePerHourUsd}/hr)`
        : `☁️ Lancer une grosse IA dans le navigateur ($${cloudGpu.pricePerHourUsd}/h)`,
      hardwareOffer: {
        title: isEn
          ? "Apple Mac Mini M4 (Silent Home AI Box)"
          : "Apple Mac Mini M4 (Mini-PC IA silencieux pour la maison)",
        subtitle: isEn
          ? "Compact, silent 25W desktop able to host local ChatGPT-class AIs 24/7 on your home Wi-Fi."
          : "Compact et silencieux (25 W), idéal pour héberger vos IA privées 24h/24 sur le Wi-Fi de la maison.",
        priceEstimateUsd: 599,
        url: buildAmazonAffiliateUrl(
          "Apple Mac Mini M4 16GB 24GB",
          partners.amazonTag,
          partners.amazonDomain
        ),
        ctaLabel: isEn
          ? "See Apple Mac Mini M4 on Amazon (~$599)"
          : "Voir l'Apple Mac Mini M4 sur Amazon (~599 $)",
      },
    };
  }

  const isApple = hardware.vendor === "apple";
  const storageQuery = isApple
    ? "Thunderbolt 4 NVMe SSD 2TB External Enclosure"
    : "Samsung 990 PRO 2TB PCIe 4.0 NVMe M.2 SSD";

  return {
    mode: "pro_local_setup",
    headline: isEn
      ? `Good news: ${hardware.name} runs ${model.name} smoothly (~${wordsPerSec} words/sec)`
      : `Bonne nouvelle : ${hardware.name} fait tourner ${model.name} avec fluidité (~${wordsPerSec} mots/sec)`,
    diagnosis: isEn
      ? `This AI takes ${result.memory.weights_gb} GB of disk space. A fast 2TB NVMe SSD lets you keep multiple AI models ready to launch in under 2 seconds without filling up your main drive.`
      : `Cette IA occupe ${result.memory.weights_gb} Go sur votre disque. Un SSD rapide de 2 To permet de garder plusieurs IA prêtes à démarrer en 2 secondes sans saturer votre disque principal.`,
    cloudGpu,
    runpodUrl,
    runpodCtaLabel: isEn
      ? `☁️ Need more power? Run in Cloud ($${cloudGpu.pricePerHourUsd}/hr)`
      : `☁️ Besoin de plus gros modèles ? Lancer en ligne ($${cloudGpu.pricePerHourUsd}/h)`,
    hardwareOffer: {
      title: isApple
        ? isEn
          ? "External Thunderbolt NVMe SSD 2TB"
          : "SSD Externe Rapide Thunderbolt 2 To"
        : isEn
          ? "Fast NVMe SSD 2TB (7,450 MB/s)"
          : "SSD Rapide NVMe 2 To (7 450 Mo/s)",
      subtitle: isEn
        ? `Store dozens of local AI models (${model.name}, Qwen, Llama, DeepSeek) without slowing down your computer.`
        : `Stockez des dizaines d'IA locales (${model.name}, Qwen, Llama, DeepSeek) sans encombrer votre ordinateur.`,
      priceEstimateUsd: 159,
      url: buildAmazonAffiliateUrl(
        storageQuery,
        partners.amazonTag,
        partners.amazonDomain
      ),
      ctaLabel: isEn
        ? "See 2TB Fast SSD on Amazon (~$159)"
        : "Voir les SSD 2 To sur Amazon (~159 $)",
    },
  };
}
