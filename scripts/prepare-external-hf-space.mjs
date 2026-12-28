import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join, resolve } from "node:path";

const [, , distArg, outArg, modeArg] = process.argv;
if (!distArg || !outArg || !modeArg) {
  console.error("Usage: node prepare-external-hf-space.mjs <distDir> <outDir> <3d|home>");
  process.exit(1);
}

const DIST_DIR = resolve(distArg);
const OUT_DIR = resolve(outArg);

function expandExtensionlessHtmlRoutes(dir) {
  let created = 0;
  for (const entry of readdirSync(dir)) {
    const fullPath = join(dir, entry);
    const st = statSync(fullPath);
    if (st.isDirectory()) {
      created += expandExtensionlessHtmlRoutes(fullPath);
    } else if (
      entry.endsWith(".html") &&
      entry !== "index.html" &&
      entry !== "404.html"
    ) {
      const slug = entry.slice(0, -".html".length);
      const slugDir = join(dir, slug);
      mkdirSync(slugDir, { recursive: true });
      cpSync(fullPath, join(slugDir, "index.html"));
      created += 1;
    }
  }
  return created;
}

if (!existsSync(DIST_DIR)) {
  throw new Error(`Missing dist directory: ${DIST_DIR}`);
}

rmSync(OUT_DIR, { recursive: true, force: true });
mkdirSync(OUT_DIR, { recursive: true });
cpSync(DIST_DIR, OUT_DIR, { recursive: true });

rmSync(join(OUT_DIR, "_headers"), { force: true });
rmSync(join(OUT_DIR, "_redirects"), { force: true });
for (const file of readdirSync(OUT_DIR)) {
  if (/^[0-9a-f]{32}\.txt$/i.test(file)) {
    rmSync(join(OUT_DIR, file), { force: true });
  }
}

const expanded = expandExtensionlessHtmlRoutes(OUT_DIR);

writeFileSync(
  join(OUT_DIR, ".gitattributes"),
  ["*.jpg filter=lfs diff=lfs merge=lfs -text", "*.jpeg filter=lfs diff=lfs merge=lfs -text", "*.png filter=lfs diff=lfs merge=lfs -text", "*.webp filter=lfs diff=lfs merge=lfs -text", ""].join("\n"),
  "utf8"
);

const readmes = {
  "3d": `---
title: Can-I-3D-Print — Printer x Filament & OrcaSlicer JSON
emoji: 🧵
colorFrom: orange
colorTo: yellow
sdk: static
app_file: index.html
pinned: false
license: mit
short_description: 3D Printer x Filament, AMS Anti-Jam & Free OrcaSlicer JSON
tags:
  - 3d-printing
  - orcaslicer
  - bambu-lab
  - filament
  - hardware
---

# 🧵 Can-I-3D-Print — 3D Printer × Filament Compatibility & Free OrcaSlicer .JSON Presets

Deterministic compatibility checker across **34 3D printers × 84 SpoolmanDB commercial spools** (Bambu AMS / AMS Lite / Creality CFS anti-jam rules, hardened nozzle wear, active drying schedules, and 1-click free **.JSON** presets for OrcaSlicer & Bambu Studio).

- **Official Web App (930+ sheets):** [https://can-i-3d-print.jybzer.workers.dev](https://can-i-3d-print.jybzer.workers.dev)
- **Can I ? Central Hardware Hub:** [https://can-i.jybzer.workers.dev](https://can-i.jybzer.workers.dev)
- **Local AI VRAM Calculator:** [https://can-i-run-llm.jybzer.workers.dev](https://can-i-run-llm.jybzer.workers.dev)
- **Home Cloud Mini-PC & NAS Calculator:** [https://can-i-self-host.jybzer.workers.dev](https://can-i-self-host.jybzer.workers.dev)
`,
  home: `---
title: Can-I-Self-Host — Mini-PC, NAS & Home Cloud Calculator
emoji: 🏠
colorFrom: blue
colorTo: cyan
sdk: static
app_file: index.html
pinned: false
license: mit
short_description: Silent Mini-PC, NAS & Docker Home Cloud Savings Simulator
tags:
  - self-hosted
  - homelab
  - docker
  - mini-pc
  - nas
  - immich
---

# 🏠 Can-I-Self-Host — Silent Mini-PC, NAS & Private Home Cloud Calculator

Verify in 1 click which quiet Mini-PC, Synology/UGREEN NAS, or Raspberry Pi runs **39 free self-hosted apps** (Immich, Jellyfin 4K, Nextcloud, Home Assistant, Local AI), calculate exact 24/7 electricity cost vs Cloud subscriptions, and generate ready-to-launch stacks.

- **Official Web App (857+ sheets):** [https://can-i-self-host.jybzer.workers.dev](https://can-i-self-host.jybzer.workers.dev)
- **Can I ? Central Hardware Hub:** [https://can-i.jybzer.workers.dev](https://can-i.jybzer.workers.dev)
- **Local AI VRAM Calculator:** [https://can-i-run-llm.jybzer.workers.dev](https://can-i-run-llm.jybzer.workers.dev)
- **3D Printing & Spool Compatibility:** [https://can-i-3d-print.jybzer.workers.dev](https://can-i-3d-print.jybzer.workers.dev)
`,
};

writeFileSync(join(OUT_DIR, "README.md"), readmes[modeArg] ?? readmes.home, "utf8");
console.log(`✅ Prepared external HF Static Space (${modeArg}) in ${OUT_DIR} (${expanded} clean routes).`);
