import { execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import os from "node:os";

import type { CliHardwareSpec, HardwareVendor } from "./engine.js";

export interface DetectedHostHardware {
  rawGpuName: string;
  detectedVramGb: number;
  systemRamGb: number;
  platform: NodeJS.Platform;
  detectionSource:
    | "cli_override"
    | "nvidia_smi"
    | "apple_sysctl"
    | "windows_cim"
    | "linux_sysfs"
    | "cpu_fallback";
  matchedSpec: CliHardwareSpec;
  isExactCatalogMatch: boolean;
  liveMacWiredLimitGb?: number;
}

function safeExec(command: string, timeoutMs = 3500): string | null {
  try {
    const out = execSync(command, {
      encoding: "utf-8",
      timeout: timeoutMs,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return out.trim() || null;
  } catch {
    return null;
  }
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Parses `nvidia-smi --query-gpu=name,memory.total --format=csv,noheader,nounits` output.
 * Sums VRAM when identical multi-GPU setups (e.g. Dual RTX 3090) are installed.
 */
export function parseNvidiaSmiCsv(
  csvOutput: string
): { name: string; vramGb: number; count: number } | null {
  const lines = csvOutput
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return null;

  const parsed: Array<{ name: string; mib: number }> = [];
  for (const line of lines) {
    const parts = line.split(",").map((p) => p.trim());
    const name = parts[0];
    const mib = Number(parts[1]);
    if (name && Number.isFinite(mib) && mib > 256) {
      parsed.push({ name, mib });
    }
  }

  if (parsed.length === 0) return null;
  parsed.sort((a, b) => b.mib - a.mib);

  const primary = parsed[0]!;
  const sameCardCount = parsed.filter((p) => p.name === primary.name).length;
  const singleGb = Math.round(primary.mib / 1024);

  if (sameCardCount >= 2) {
    return {
      name: `${sameCardCount}x ${primary.name}`,
      vramGb: singleGb * sameCardCount,
      count: sameCardCount,
    };
  }

  return {
    name: primary.name,
    vramGb: Math.max(1, singleGb),
    count: 1,
  };
}

export interface WindowsVideoAdapterJson {
  Name?: string;
  VramBytes?: number;
}

/**
 * Parses JSON emitted by PowerShell CIM / Registry 64-bit `qwMemorySize` probe,
 * ignoring virtual/basic display adapters and preferring discrete GPUs.
 */
export function parseWindowsAdapterJson(
  rawJson: string
): { name: string; vramGb: number } | null {
  try {
    const parsed = JSON.parse(rawJson) as
      | WindowsVideoAdapterJson
      | WindowsVideoAdapterJson[];
    const list = Array.isArray(parsed) ? parsed : [parsed];

    const candidates = list
      .filter((item) => {
        const n = (item.Name ?? "").toLowerCase();
        if (!n) return false;
        if (
          n.includes("microsoft basic") ||
          n.includes("remote desktop") ||
          n.includes("parsec") ||
          n.includes("virtual")
        ) {
          return false;
        }
        return true;
      })
      .map((item) => ({
        name: (item.Name ?? "Unknown GPU").trim(),
        vramGb: round1(Math.max(0, (item.VramBytes ?? 0) / 1024 ** 3)),
      }))
      .sort((a, b) => b.vramGb - a.vramGb);

    return candidates[0] ?? null;
  } catch {
    return null;
  }
}

/**
 * Matches a raw GPU/SoC name & VRAM size against the 60-entry catalog,
 * or synthesizes a realistic custom hardware profile when unlisted.
 */
export function matchHardwareToCatalog(
  rawName: string,
  vramGb: number,
  vendorHint: HardwareVendor,
  isUnified: boolean,
  catalog: readonly CliHardwareSpec[]
): { spec: CliHardwareSpec; isExact: boolean } {
  const norm = rawName
    .toLowerCase()
    .replace(/\(r\)|\(tm\)|graphics|gpu|series|geforce|radeon/g, " ")
    .replace(/[^a-z0-9+]+/g, " ")
    .trim();

  // Direct slug check first
  const bySlug = catalog.find(
    (h) => h.slug === rawName.toLowerCase().trim()
  );
  if (bySlug) {
    return { spec: bySlug, isExact: true };
  }

  // Dual RTX 3090 check
  if (norm.includes("2x") && norm.includes("3090") && vramGb >= 46) {
    const dual = catalog.find((h) => h.slug === "dual-rtx-3090-48gb");
    if (dual) return { spec: dual, isExact: true };
  }

  let bestScore = -1;
  let bestItem: CliHardwareSpec | null = null;

  for (const item of catalog) {
    let score = 0;
    if (item.vendor === vendorHint) score += 20;
    if (item.memory_type === (isUnified ? "unified" : "dedicated")) score += 15;

    const itemTokens = item.slug
      .split("-")
      .filter((t) => t.length >= 2 && !t.endsWith("gb"));

    let matchedTokens = 0;
    for (const tok of itemTokens) {
      const rx = new RegExp(`\\b${tok.replace("+", "\\+")}\\b`, "i");
      if (rx.test(norm)) {
        matchedTokens += 1;
        score += /^\d{3,4}$/.test(tok) ? 45 : 18;
      }
    }

    // Penalize mismatched Ti / Super / Max / Pro / Ultra modifiers
    for (const mod of ["ti", "super", "max", "ultra", "pro", "xtx", "xt", "gre", "laptop"]) {
      const inRaw = new RegExp(`\\b${mod}\\b`, "i").test(norm);
      const inItem = item.slug.split("-").includes(mod);
      if (inRaw !== inItem) {
        score -= 22;
      }
    }

    const vramDiff = Math.abs(item.vram_gb - vramGb);
    if (vramDiff <= 1) {
      score += 35;
    } else if (vramDiff <= 2.5) {
      score += 15;
    } else {
      score -= vramDiff * 3;
    }

    if (matchedTokens >= 1 && score > bestScore) {
      bestScore = score;
      bestItem = item;
    }
  }

  if (bestItem && bestScore >= 65) {
    return { spec: bestItem, isExact: true };
  }

  // Synthesize realistic profile for older/unlisted GPUs or CPU/iGPU fallback
  const fallbackSlug =
    catalog.find(
      (h) =>
        h.vendor === vendorHint &&
        Math.abs(h.vram_gb - vramGb) <= 4
    )?.slug ?? "rtx-3060-12gb";

  const estimatedBw = isUnified
    ? vendorHint === "apple"
      ? 100
      : 90
    : vramGb >= 16
      ? 448
      : vramGb >= 10
        ? 320
        : vramGb >= 6
          ? 224
          : 128;

  const synthetic: CliHardwareSpec = {
    slug: fallbackSlug,
    name: `${rawName} (${vramGb}GB)`,
    vendor: vendorHint,
    category: isUnified ? "unified_apu" : "consumer_gpu",
    memory_type: isUnified ? "unified" : "dedicated",
    vram_gb: Math.max(2, round1(vramGb)),
    bandwidth_gbps: estimatedBw,
    gpu_alloc_ratio: isUnified ? 0.72 : 1.0,
    os_overhead_gb: isUnified ? Math.min(4.5, vramGb * 0.28) : 0.7,
    efficiency_factor: vendorHint === "nvidia" ? 0.7 : 0.63,
    popularity_rank: 60,
    approx_price_usd: 299,
    affiliate_query: "NVIDIA GeForce RTX 3060 12GB",
  };

  return { spec: synthetic, isExact: false };
}

function inferVendor(name: string): HardwareVendor {
  const lower = name.toLowerCase();
  if (lower.includes("apple") || /\bm[1-5]\b/.test(lower)) return "apple";
  if (
    lower.includes("nvidia") ||
    lower.includes("geforce") ||
    lower.includes("rtx") ||
    lower.includes("gtx") ||
    lower.includes("tesla") ||
    lower.includes("quadro")
  ) {
    return "nvidia";
  }
  if (lower.includes("amd") || lower.includes("radeon") || lower.includes("ryzen")) {
    return "amd";
  }
  return "intel";
}

export function detectLocalHardware(
  catalog: readonly CliHardwareSpec[],
  gpuOverride?: string
): DetectedHostHardware {
  const platform = os.platform();
  const systemRamGb = Math.max(4, Math.round(os.totalmem() / 1024 ** 3));

  // 0. Explicit CLI --gpu override
  if (gpuOverride) {
    const query = gpuOverride.trim().toLowerCase();
    const direct =
      catalog.find((h) => h.slug === query) ??
      catalog.find((h) => h.name.toLowerCase().includes(query));

    if (direct) {
      return {
        rawGpuName: direct.name,
        detectedVramGb: direct.vram_gb,
        systemRamGb,
        platform,
        detectionSource: "cli_override",
        matchedSpec: direct,
        isExactCatalogMatch: true,
      };
    }
  }

  // 1. Probe NVIDIA GPU via nvidia-smi (works identically on Windows & Linux)
  const nvidiaCsv = safeExec(
    "nvidia-smi --query-gpu=name,memory.total --format=csv,noheader,nounits"
  );
  if (nvidiaCsv) {
    const nv = parseNvidiaSmiCsv(nvidiaCsv);
    if (nv) {
      const matched = matchHardwareToCatalog(
        nv.name,
        nv.vramGb,
        "nvidia",
        false,
        catalog
      );
      return {
        rawGpuName: nv.name,
        detectedVramGb: nv.vramGb,
        systemRamGb,
        platform,
        detectionSource: "nvidia_smi",
        matchedSpec: matched.spec,
        isExactCatalogMatch: matched.isExact,
      };
    }
  }

  // 2. macOS Apple Silicon probe via sysctl
  if (platform === "darwin" && os.arch() === "arm64") {
    const cpuBrand =
      safeExec("sysctl -n machdep.cpu.brand_string") ?? "Apple Silicon";
    const memBytesStr = safeExec("sysctl -n hw.memsize");
    const unifiedGb = memBytesStr
      ? Math.round(Number(memBytesStr) / 1024 ** 3)
      : systemRamGb;

    const wiredLimitStr = safeExec("sysctl -n iogpu.wired_limit_mb");
    const wiredMb = wiredLimitStr ? Number(wiredLimitStr) : 0;
    const liveWiredGb =
      Number.isFinite(wiredMb) && wiredMb > 1024
        ? round1(wiredMb / 1024)
        : undefined;

    const matched = matchHardwareToCatalog(
      `${cpuBrand} ${unifiedGb}GB`,
      unifiedGb,
      "apple",
      true,
      catalog
    );

    const result: DetectedHostHardware = {
      rawGpuName: `${cpuBrand} (${unifiedGb}GB Unified)`,
      detectedVramGb: unifiedGb,
      systemRamGb: unifiedGb,
      platform,
      detectionSource: "apple_sysctl",
      matchedSpec: matched.spec,
      isExactCatalogMatch: matched.isExact,
    };
    if (liveWiredGb !== undefined) {
      result.liveMacWiredLimitGb = liveWiredGb;
    }
    return result;
  }

  // 3. Windows PowerShell 64-bit Registry qwMemorySize + CIM probe (AMD Radeon, Intel Arc, APU)
  if (platform === "win32") {
    const psScript =
      "$reg = Get-ItemProperty -Path 'HKLM:\\SYSTEM\\ControlSet001\\Control\\Class\\{4d36e968-e325-11ce-bfc1-08002be10318}\\0*' -ErrorAction SilentlyContinue | Where-Object { $_.'HardwareInformation.qwMemorySize' } | ForEach-Object { [PSCustomObject]@{ Name = $_.DriverDesc; VramBytes = [int64]$_.'HardwareInformation.qwMemorySize' } }; if ($reg) { $reg | ConvertTo-Json -Compress } else { Get-CimInstance Win32_VideoController | Select-Object Name, @{N='VramBytes';E={[int64]$_.AdapterRAM}} | ConvertTo-Json -Compress }";
    const winJson = safeExec(
      `powershell -NoProfile -NonInteractive -Command "${psScript}"`,
      5000
    );
    if (winJson) {
      const winGpu = parseWindowsAdapterJson(winJson);
      if (winGpu && winGpu.vramGb >= 1.5) {
        const vendor = inferVendor(winGpu.name);
        const isUnifiedApu =
          winGpu.name.toLowerCase().includes("radeon(tm) 8060s") ||
          winGpu.name.toLowerCase().includes("ryzen ai max");
        const effectiveVram = isUnifiedApu ? systemRamGb : winGpu.vramGb;
        const matched = matchHardwareToCatalog(
          winGpu.name,
          effectiveVram,
          vendor,
          isUnifiedApu,
          catalog
        );
        return {
          rawGpuName: winGpu.name,
          detectedVramGb: effectiveVram,
          systemRamGb,
          platform,
          detectionSource: "windows_cim",
          matchedSpec: matched.spec,
          isExactCatalogMatch: matched.isExact,
        };
      }
    }
  }

  // 4. Linux sysfs DRM VRAM probe (AMD amdgpu / Intel Xe)
  if (platform === "linux" && existsSync("/sys/class/drm")) {
    try {
      const entries = readdirSync("/sys/class/drm").filter((d) =>
        /^card\d+$/.test(d)
      );
      let bestBytes = 0;
      for (const card of entries) {
        const vramFile = `/sys/class/drm/${card}/device/mem_info_vram_total`;
        if (existsSync(vramFile)) {
          const bytes = Number(readFileSync(vramFile, "utf-8").trim());
          if (Number.isFinite(bytes) && bytes > bestBytes) {
            bestBytes = bytes;
          }
        }
      }

      if (bestBytes > 1024 ** 3) {
        const vramGb = Math.round(bestBytes / 1024 ** 3);
        const lspciLine =
          safeExec("lspci | grep -iE 'VGA|3D|Display' | head -n 1") ??
          "Linux Discrete GPU";
        const cleanName = lspciLine.replace(/^[0-9a-f:.]+\s+[^:]+:\s*/i, "").trim();
        const vendor = inferVendor(cleanName);
        const matched = matchHardwareToCatalog(
          cleanName,
          vramGb,
          vendor,
          false,
          catalog
        );
        return {
          rawGpuName: cleanName,
          detectedVramGb: vramGb,
          systemRamGb,
          platform,
          detectionSource: "linux_sysfs",
          matchedSpec: matched.spec,
          isExactCatalogMatch: matched.isExact,
        };
      }
    } catch {
      // Fall through cleanly to CPU/RAM mode
    }
  }

  // 5. Headless VM / CPU + Unified System RAM fallback
  const cpuModel = os.cpus()[0]?.model?.trim() || "CPU System RAM Mode";
  const fallbackSpec: CliHardwareSpec = {
    slug: "rtx-3060-12gb",
    name: `CPU / RAM Système (${cpuModel})`,
    vendor: "intel",
    category: "unified_apu",
    memory_type: "unified",
    vram_gb: systemRamGb,
    bandwidth_gbps: 48,
    gpu_alloc_ratio: 0.72,
    os_overhead_gb: Math.min(4.5, Math.max(2.0, systemRamGb * 0.28)),
    efficiency_factor: 0.62,
    popularity_rank: 60,
    approx_price_usd: 0,
    affiliate_query: "NVIDIA GeForce RTX 3060 12GB",
  };

  return {
    rawGpuName: cpuModel,
    detectedVramGb: systemRamGb,
    systemRamGb,
    platform,
    detectionSource: "cpu_fallback",
    matchedSpec: fallbackSpec,
    isExactCatalogMatch: false,
  };
}
