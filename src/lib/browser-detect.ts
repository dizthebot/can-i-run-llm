import type { HardwareSpec, SiteLocale } from "../types/index.js";

export interface BrowserHardwareProbe {
  renderer: string;
  vendor: string;
  webgpuDescription?: string;
  webgpuMaxBufferBytes?: number;
  deviceMemoryGb?: number;
  hardwareConcurrency?: number;
  platform: string;
  userAgent: string;
  maxTouchPoints?: number;
}

export type DetectionConfidence = "exact" | "tier_with_variants" | "heuristic";

export interface BrowserHardwareMatch {
  matchedSlug: string;
  detectedLabel: string;
  sourceMethod: "webgpu" | "webgl" | "platform_heuristic";
  confidence: DetectionConfidence;
  isMobileDevice: boolean;
  needsMemoryConfirmation: boolean;
  variantSlugs: string[];
  explanationFr: string;
  explanationEn: string;
}

interface GpuRule {
  pattern: RegExp;
  slug: string;
  variants?: readonly string[];
  needsMemoryConfirmation?: boolean;
}

const DISCRETE_AND_APPLE_RULES: readonly GpuRule[] = [
  // NVIDIA RTX 50 Series
  {
    pattern: /rtx\s*5090\s*laptop|5090\s*mobile/i,
    slug: "rtx-5090-laptop-24gb",
  },
  { pattern: /rtx\s*5090\b/i, slug: "rtx-5090-32gb" },
  { pattern: /rtx\s*5080\b/i, slug: "rtx-5080-16gb" },
  { pattern: /rtx\s*5070\s*ti\b/i, slug: "rtx-5070-ti-16gb" },
  { pattern: /rtx\s*5070\b/i, slug: "rtx-5070-12gb" },
  {
    pattern: /rtx\s*5060\s*ti\b/i,
    slug: "rtx-5060-ti-16gb",
    variants: ["rtx-5060-ti-8gb", "rtx-5060-ti-16gb"],
    needsMemoryConfirmation: true,
  },
  { pattern: /rtx\s*5060\b/i, slug: "rtx-5060-8gb" },

  // NVIDIA RTX 40 Series
  {
    pattern: /rtx\s*4090\s*laptop|4090\s*mobile/i,
    slug: "rtx-4090-laptop-16gb",
  },
  { pattern: /rtx\s*4090\b/i, slug: "rtx-4090-24gb" },
  { pattern: /rtx\s*4080\s*super\b/i, slug: "rtx-4080-super-16gb" },
  { pattern: /rtx\s*4080\b/i, slug: "rtx-4080-16gb" },
  {
    pattern: /rtx\s*4070\s*ti\s*super\b/i,
    slug: "rtx-4070-ti-super-16gb",
  },
  { pattern: /rtx\s*4070\s*ti\b/i, slug: "rtx-4070-ti-12gb" },
  { pattern: /rtx\s*4070\s*super\b/i, slug: "rtx-4070-super-12gb" },
  { pattern: /rtx\s*4070\b/i, slug: "rtx-4070-12gb" },
  {
    pattern: /rtx\s*4060\s*ti\b/i,
    slug: "rtx-4060-ti-16gb",
    variants: ["rtx-4060-ti-8gb", "rtx-4060-ti-16gb"],
    needsMemoryConfirmation: true,
  },
  { pattern: /rtx\s*4060\b/i, slug: "rtx-4060-8gb" },

  // NVIDIA RTX 30 Series & Workstation
  { pattern: /rtx\s*3090\s*ti\b/i, slug: "rtx-3090-ti-24gb" },
  {
    pattern: /rtx\s*3090\b/i,
    slug: "rtx-3090-24gb",
    variants: ["rtx-3090-24gb", "dual-rtx-3090-48gb"],
  },
  { pattern: /rtx\s*3080\s*ti\b/i, slug: "rtx-3080-ti-12gb" },
  {
    pattern: /rtx\s*3080\b/i,
    slug: "rtx-3080-10gb",
    variants: ["rtx-3080-10gb", "rtx-3080-12gb"],
    needsMemoryConfirmation: true,
  },
  { pattern: /rtx\s*3070\b/i, slug: "rtx-3070-8gb" },
  { pattern: /rtx\s*3060\b/i, slug: "rtx-3060-12gb" },
  { pattern: /rtx\s*6000\s*ada\b/i, slug: "rtx-6000-ada-48gb" },
  { pattern: /rtx\s*a6000\b/i, slug: "rtx-a6000-48gb" },
  { pattern: /rtx\s*a5000\b/i, slug: "rtx-a5000-24gb" },
  { pattern: /rtx\s*a4000\b/i, slug: "rtx-a4000-16gb" },
  { pattern: /tesla\s*p40\b/i, slug: "tesla-p40-24gb" },
  { pattern: /\bl40s\b/i, slug: "nvidia-l40s-48gb" },
  { pattern: /\ba100\b/i, slug: "nvidia-a100-80gb" },

  // AMD Radeon RX & PRO & Strix Halo
  {
    pattern: /radeon\s*8060s|ryzen\s*ai\s*max/i,
    slug: "ryzen-ai-max-plus-395-64gb",
    variants: [
      "ryzen-ai-max-plus-395-64gb",
      "ryzen-ai-max-plus-395-128gb",
    ],
    needsMemoryConfirmation: true,
  },
  { pattern: /radeon\s*pro\s*w7900/i, slug: "radeon-pro-w7900-48gb" },
  { pattern: /rx\s*9070\s*xt/i, slug: "rx-9070-xt-16gb" },
  { pattern: /rx\s*7900\s*xtx/i, slug: "rx-7900-xtx-24gb" },
  { pattern: /rx\s*7900\s*xt\b/i, slug: "rx-7900-xt-20gb" },
  { pattern: /rx\s*7900\s*gre/i, slug: "rx-7900-gre-16gb" },
  { pattern: /rx\s*7800\s*xt/i, slug: "rx-7800-xt-16gb" },
  { pattern: /rx\s*7600\s*xt/i, slug: "rx-7600-xt-16gb" },
  { pattern: /rx\s*6950\s*xt/i, slug: "rx-6950-xt-16gb" },
  { pattern: /rx\s*6800\s*xt/i, slug: "rx-6800-xt-16gb" },

  // Intel Arc Discrete
  { pattern: /arc(?:\(tm\))?\s*a770/i, slug: "intel-arc-a770-16gb" },
  { pattern: /arc(?:\(tm\))?\s*b580/i, slug: "intel-arc-b580-12gb" },

  // Apple Silicon Unmasked Chips (Chrome / Edge / Brave / Firefox on macOS)
  {
    pattern: /apple\s*m[34]\s*ultra/i,
    slug: "mac-studio-m3-ultra-256gb",
    variants: ["mac-studio-m2-ultra-192gb", "mac-studio-m3-ultra-256gb"],
    needsMemoryConfirmation: true,
  },
  {
    pattern: /apple\s*m[12]\s*ultra/i,
    slug: "mac-studio-m2-ultra-192gb",
    variants: ["mac-studio-m2-ultra-192gb", "mac-studio-m3-ultra-256gb"],
    needsMemoryConfirmation: true,
  },
  {
    pattern: /apple\s*m4\s*max/i,
    slug: "macbook-pro-m4-max-64gb",
    variants: [
      "macbook-pro-m4-max-36gb",
      "macbook-pro-m4-max-48gb",
      "macbook-pro-m4-max-64gb",
      "macbook-pro-m4-max-128gb",
    ],
    needsMemoryConfirmation: true,
  },
  {
    pattern: /apple\s*m[123]\s*max/i,
    slug: "macbook-pro-m4-max-64gb",
    variants: [
      "macbook-pro-m4-max-36gb",
      "macbook-pro-m4-max-64gb",
      "macbook-pro-m3-max-128gb",
    ],
    needsMemoryConfirmation: true,
  },
  {
    pattern: /apple\s*m[1234]\s*pro/i,
    slug: "mac-mini-m4-pro-48gb",
    variants: [
      "mac-mini-m4-pro-24gb",
      "mac-mini-m4-pro-48gb",
      "mac-mini-m4-pro-64gb",
    ],
    needsMemoryConfirmation: true,
  },
  {
    pattern: /apple\s*m[1234]\b/i,
    slug: "mac-mini-m4-16gb",
    variants: ["mac-mini-m4-16gb", "mac-mini-m4-24gb"],
    needsMemoryConfirmation: true,
  },
];

export function cleanRendererLabel(rawRenderer: string): string {
  const withoutHex = rawRenderer.trim().replace(/\s*\(0x[0-9a-f]+\)/gi, "");
  if (!withoutHex) return "";
  const angleMatch = withoutHex.match(/^ANGLE\s*\([^,]+,\s*([^,)]+)/i);
  const inner = angleMatch?.[1] ? angleMatch[1] : withoutHex;
  return inner
    .replace(/^ANGLE Metal Renderer:\s*/i, "")
    .replace(/\s*Direct3D\d+.*$/i, "")
    .replace(/\s*\/PCIe\/SSE2$/i, "")
    .replace(/\s*vs_\d+_\d+.*$/i, "")
    .trim();
}

export function matchBrowserHardwareProbe(
  probe: BrowserHardwareProbe,
  catalog: readonly HardwareSpec[]
): BrowserHardwareMatch {
  const validSlugs = new Set(catalog.map((h) => h.slug));
  const ensureSlug = (preferred: string): string =>
    validSlugs.has(preferred) ? preferred : (catalog[0]?.slug ?? "rtx-3060-12gb");
  const filterVariants = (list: readonly string[]): string[] =>
    list.filter((s) => validSlugs.has(s));

  const combinedGpuText = [probe.webgpuDescription ?? "", probe.renderer]
    .filter(Boolean)
    .join(" | ");
  const cleanedLabel =
    cleanRendererLabel(probe.webgpuDescription || probe.renderer) ||
    probe.vendor ||
    "Appareil Local";
  const sourceMethod: "webgpu" | "webgl" | "platform_heuristic" =
    probe.webgpuDescription
      ? "webgpu"
      : probe.renderer
        ? "webgl"
        : "platform_heuristic";

  const ua = probe.userAgent ?? "";
  const isExplicitIphoneOrIpod =
    /iphone|ipod/i.test(ua) || /iphone|ipod/i.test(probe.platform);
  const isExplicitIpad =
    /ipad/i.test(ua) || /ipad/i.test(probe.platform);
  const isMacDesktopUa =
    !isExplicitIphoneOrIpod &&
    !isExplicitIpad &&
    (/mac/i.test(probe.platform) || /macintosh/i.test(ua));
  const isIpad =
    isExplicitIpad || (isMacDesktopUa && (probe.maxTouchPoints ?? 0) > 2);
  const isTouchAppleMobile = isExplicitIphoneOrIpod || isIpad;
  const isMacPlatform = isMacDesktopUa && !isIpad;
  const isAndroidMobile =
    /android/i.test(ua) ||
    /\b(adreno|mali-g|immortalis|xclipse|powervr)\b/i.test(combinedGpuText);

  // 1. Mobile First: iPhone / iPad (iOS & iPadOS)
  if (isTouchAppleMobile) {
    const defaultSlug = isIpad ? "iphone-ipad-12gb" : "iphone-8gb";
    const variants = filterVariants(["iphone-8gb", "iphone-ipad-12gb"]);
    const label = isIpad ? "Apple iPad" : "Apple iPhone";

    return {
      matchedSlug: ensureSlug(defaultSlug),
      detectedLabel: label,
      sourceMethod,
      confidence: "tier_with_variants",
      isMobileDevice: true,
      needsMemoryConfirmation: true,
      variantSlugs: variants,
      explanationFr: `${label} détecté ! Voici les IA légères qui tournent directement sur votre appareil (via l'appli gratuite PocketPal AI). Vous pouvez aussi simuler votre PC ou Mac de la maison ci-dessous.`,
      explanationEn: `${label} detected! Below are the lightweight AI models that run directly offline on your device (via the free PocketPal AI app). You can also test your home PC or Mac below.`,
    };
  }

  // 2. Mobile First: Android Smartphones & Tablets
  if (isAndroidMobile) {
    const isFlagshipGpu =
      /adreno\s*\(tm\)\s*(?:740|750|830|[89]\d\d)|immortalis/i.test(
        combinedGpuText
      );
    const defaultAndroidSlug = isFlagshipGpu
      ? "android-phone-12gb"
      : "android-phone-8gb";
    const variants = filterVariants([
      "android-phone-8gb",
      "android-phone-12gb",
      "android-phone-16gb",
    ]);
    const gpuTag =
      cleanedLabel && !/^(webkit|mozilla|google|angle|appareil local)$/i.test(cleanedLabel)
        ? `Smartphone Android (${cleanedLabel})`
        : "Smartphone Android";

    return {
      matchedSlug: ensureSlug(defaultAndroidSlug),
      detectedLabel: gpuTag,
      sourceMethod,
      confidence: "tier_with_variants",
      isMobileDevice: true,
      needsMemoryConfirmation: true,
      variantSlugs: variants,
      explanationFr: `${gpuTag} détecté ! Voici les IA gratuites capables de tourner hors-ligne sur votre téléphone (via PocketPal AI). Sélectionnez la RAM de votre téléphone ci-dessous — ou testez votre PC / Mac de la maison en 1 tap !`,
      explanationEn: `${gpuTag} detected! Below are the free AI models that can run offline right on your phone (via PocketPal AI). Confirm your phone's RAM below — or switch to your home PC / Mac in 1 tap!`,
    };
  }

  // 3. Check Discrete Desktop/Laptop GPUs & Named Apple Silicon Mac Chips
  for (const rule of DISCRETE_AND_APPLE_RULES) {
    if (rule.pattern.test(combinedGpuText)) {
      let chosenSlug = rule.slug;
      if (
        rule.variants &&
        rule.variants.length === 2 &&
        probe.webgpuMaxBufferBytes
      ) {
        const maxBufGb = probe.webgpuMaxBufferBytes / 1024 ** 3;
        if (maxBufGb >= 10) {
          const sixteenVariant = rule.variants.find((s) => s.includes("16gb"));
          if (sixteenVariant) chosenSlug = sixteenVariant;
        }
      }

      const matchedSlug = ensureSlug(chosenSlug);
      const variants = filterVariants(rule.variants ?? []);
      const needsMem = Boolean(
        rule.needsMemoryConfirmation && variants.length > 1
      );
      const isApple = matchedSlug.startsWith("mac");

      return {
        matchedSlug,
        detectedLabel: cleanedLabel,
        sourceMethod,
        confidence: needsMem ? "tier_with_variants" : "exact",
        isMobileDevice: false,
        needsMemoryConfirmation: needsMem,
        variantSlugs: variants,
        explanationFr: needsMem
          ? isApple
            ? `Mac détecté (${cleanedLabel}). Par confidentialité, les navigateurs masquent la RAM exacte des Mac : cliquez sur votre mémoire ci-dessous.`
            : `Carte graphique détectée (${cleanedLabel}). Cliquez sur votre capacité mémoire ci-dessous si besoin.`
          : `Carte graphique identifiée automatiquement (${cleanedLabel}).`,
        explanationEn: needsMem
          ? isApple
            ? `Mac detected (${cleanedLabel}). Browsers mask exact Mac RAM capacity for privacy — tap your memory size below.`
            : `Graphics card detected (${cleanedLabel}). Confirm your memory variant below if needed.`
          : `Graphics card identified automatically (${cleanedLabel}).`,
      };
    }
  }

  // 4. Safari on macOS Desktop (masks renderer as "Apple GPU")
  if (isMacPlatform || /apple gpu/i.test(combinedGpuText)) {
    const variants = filterVariants([
      "mac-mini-m4-16gb",
      "mac-mini-m4-24gb",
      "mac-mini-m4-pro-24gb",
      "mac-mini-m4-pro-48gb",
      "macbook-pro-m4-max-64gb",
      "macbook-pro-m4-max-128gb",
    ]);
    return {
      matchedSlug: ensureSlug("mac-mini-m4-16gb"),
      detectedLabel: "Mac Apple Silicon",
      sourceMethod,
      confidence: "tier_with_variants",
      isMobileDevice: false,
      needsMemoryConfirmation: true,
      variantSlugs: variants,
      explanationFr:
        "Mac Apple Silicon détecté. Safari masque le modèle exact et la RAM : cliquez sur la mémoire de votre Mac ci-dessous.",
      explanationEn:
        "Apple Silicon Mac detected. Safari masks the exact chip and RAM size — tap your Mac's memory size below.",
    };
  }

  // 5. Desktop / Office Laptop without Dedicated GPU (Windows / Linux iGPU or CPU)
  const cores = probe.hardwareConcurrency ?? 4;
  const devMem = probe.deviceMemoryGb ?? 8;
  const defaultCpuSlug =
    devMem < 8 || cores <= 6
      ? "laptop-cpu-8gb"
      : cores >= 14
        ? "desktop-cpu-32gb"
        : "laptop-cpu-16gb";
  const cpuVariants = filterVariants([
    "laptop-cpu-8gb",
    "laptop-cpu-16gb",
    "desktop-cpu-32gb",
  ]);

  const igpuLabel =
    cleanedLabel && !/^(webkit|mozilla|google|angle|appareil local)$/i.test(cleanedLabel)
      ? `${cleanedLabel} (${cores} cœurs)`
      : `PC sans carte graphique dédiée (${cores} cœurs)`;

  return {
    matchedSlug: ensureSlug(defaultCpuSlug),
    detectedLabel: igpuLabel,
    sourceMethod,
    confidence: "tier_with_variants",
    isMobileDevice: false,
    needsMemoryConfirmation: true,
    variantSlugs: cpuVariants,
    explanationFr: `PC avec puce graphique intégrée détecté (${igpuLabel}). Les navigateurs limitent l'affichage à 8 Go : cliquez sur votre vraie mémoire RAM (8, 16 ou 32 Go) ci-dessous.`,
    explanationEn: `PC with integrated graphics detected (${igpuLabel}). Browsers cap reported RAM at 8 GB — tap your actual RAM size (8, 16, or 32 GB) below.`,
  };
}

/**
 * Queries WebGPU (when available) and WebGL `WEBGL_debug_renderer_info` in the browser
 * without loading any external library or sending telemetry anywhere (100% local in-browser).
 */
export async function probeBrowserHardware(): Promise<BrowserHardwareProbe> {
  const nav = typeof navigator !== "undefined" ? navigator : undefined;
  const probe: BrowserHardwareProbe = {
    renderer: "",
    vendor: "",
    platform: nav?.platform ?? "",
    userAgent: nav?.userAgent ?? "",
  };

  if (nav) {
    const extNav = nav as Navigator & {
      deviceMemory?: number;
      gpu?: {
        requestAdapter: (opts?: {
          powerPreference?: "high-performance" | "low-power";
        }) => Promise<{
          info?: {
            vendor?: string;
            architecture?: string;
            device?: string;
            description?: string;
          };
          limits?: {
            maxBufferSize?: number;
          };
        } | null>;
      };
    };

    if (typeof extNav.deviceMemory === "number") {
      probe.deviceMemoryGb = extNav.deviceMemory;
    }
    if (typeof nav.hardwareConcurrency === "number") {
      probe.hardwareConcurrency = nav.hardwareConcurrency;
    }
    if (typeof nav.maxTouchPoints === "number") {
      probe.maxTouchPoints = nav.maxTouchPoints;
    }

    if (extNav.gpu && typeof extNav.gpu.requestAdapter === "function") {
      try {
        const adapter = await extNav.gpu.requestAdapter({
          powerPreference: "high-performance",
        });
        if (adapter) {
          const desc = [
            adapter.info?.description,
            adapter.info?.device,
            adapter.info?.vendor,
          ]
            .filter(Boolean)
            .join(" ")
            .trim();
          if (desc) {
            probe.webgpuDescription = desc;
          }
          if (typeof adapter.limits?.maxBufferSize === "number") {
            probe.webgpuMaxBufferBytes = adapter.limits.maxBufferSize;
          }
        }
      } catch {
        // Fall through cleanly to WebGL
      }
    }
  }

  if (typeof document !== "undefined") {
    try {
      const canvas = document.createElement("canvas");
      const gl = (canvas.getContext("webgl2", {
        powerPreference: "high-performance",
      }) ??
        canvas.getContext("webgl", {
          powerPreference: "high-performance",
        })) as WebGLRenderingContext | null;

      if (gl) {
        const debugExt = gl.getExtension("WEBGL_debug_renderer_info");
        if (debugExt) {
          const unmaskedRenderer = gl.getParameter(
            debugExt.UNMASKED_RENDERER_WEBGL
          );
          const unmaskedVendor = gl.getParameter(
            debugExt.UNMASKED_VENDOR_WEBGL
          );
          if (typeof unmaskedRenderer === "string") {
            probe.renderer = unmaskedRenderer;
          }
          if (typeof unmaskedVendor === "string") {
            probe.vendor = unmaskedVendor;
          }
        }
        if (!probe.renderer) {
          const fallbackRenderer = gl.getParameter(gl.RENDERER);
          if (typeof fallbackRenderer === "string") {
            probe.renderer = fallbackRenderer;
          }
        }
        const loseCtx = gl.getExtension("WEBGL_lose_context");
        loseCtx?.loseContext();
      }
    } catch {
      // Ignore headless / disabled WebGL errors
    }
  }

  return probe;
}

export function formatShortVariantPill(
  hw: HardwareSpec,
  locale: SiteLocale
): string {
  const unit = locale === "en" ? "GB" : "Go";
  if (hw.category === "mobile_device") {
    if (hw.slug.startsWith("iphone")) {
      return hw.vram_gb >= 12
        ? `📱 iPhone Pro / iPad (12 ${unit}+)`
        : `📱 iPhone (8 ${unit})`;
    }
    return `📱 Android (${hw.vram_gb} ${unit} RAM)`;
  }
  if (hw.category === "apple_silicon") {
    const chipMatch = hw.name.match(/M\d(?:\s+(?:Pro|Max|Ultra))?/i);
    const chip = chipMatch?.[0] ?? "Mac";
    return `🍎 ${chip} · ${hw.vram_gb} ${unit}`;
  }
  if (hw.category === "cpu_only") {
    return locale === "en"
      ? `💻 ${hw.vram_gb} GB RAM`
      : `💻 ${hw.vram_gb} Go RAM`;
  }
  return `${hw.vram_gb} ${unit} VRAM`;
}
