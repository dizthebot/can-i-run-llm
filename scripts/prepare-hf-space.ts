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

const ROOT_DIR = process.cwd();
const DIST_DIR = resolve(ROOT_DIR, "dist");
const OUT_DIR = resolve(ROOT_DIR, ".hf-space-dist");

function expandExtensionlessHtmlRoutes(dir: string): number {
  let created = 0;
  const entries = readdirSync(dir);
  for (const entry of entries) {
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

function main(): void {
  if (!existsSync(DIST_DIR)) {
    throw new Error(
      `Missing ${DIST_DIR}. Run "npm run build" before "scripts/prepare-hf-space.ts".`
    );
  }

  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });
  cpSync(DIST_DIR, OUT_DIR, { recursive: true });

  // Remove Cloudflare-specific edge headers & domain-specific IndexNow key file
  rmSync(join(OUT_DIR, "_headers"), { force: true });
  for (const file of readdirSync(OUT_DIR)) {
    if (/^[0-9a-f]{32}\.txt$/i.test(file)) {
      rmSync(join(OUT_DIR, file), { force: true });
    }
  }

  // Ensure /models/<slug> and /run/<pair> resolve cleanly on Hugging Face Static nginx
  const expanded = expandExtensionlessHtmlRoutes(OUT_DIR);

  // Configure Git LFS tracking for binary images on Hugging Face Hub
  const gitAttributes = [
    "*.jpg filter=lfs diff=lfs merge=lfs -text",
    "*.jpeg filter=lfs diff=lfs merge=lfs -text",
    "*.png filter=lfs diff=lfs merge=lfs -text",
    "*.webp filter=lfs diff=lfs merge=lfs -text",
    "",
  ].join("\n");
  writeFileSync(join(OUT_DIR, ".gitattributes"), gitAttributes, "utf8");

  // Write Hugging Face Static Space metadata README.md
  const spaceReadme = `---
title: Can I Run This LLM?
emoji: ⚡
colorFrom: yellow
colorTo: green
sdk: static
app_file: index.html
pinned: true
license: mit
short_description: Local LLM VRAM, GQA/MLA KV-Cache & GPU/Mac tok/s Matrix
tags:
  - llm
  - vram
  - gguf
  - ollama
  - llama-cpp
  - apple-silicon
  - localllama
---

# ⚡ Can I Run This LLM? — Hardware VRAM, KV-Cache & Bandwidth Matrix

Deterministic physics-based **VRAM, GQA / DeepSeek MLA KV-Cache & Memory Bandwidth (\`tok/s\`)** simulator for **60 open-weights LLMs × 63 GPUs / Apple Silicon Macs / CPUs** across **8 GGUF quantizations** (Bilingual **EN / FR**).

- **Zero-Install Local Hardware Detector CLI:** \`npx can-i-run-this-llm\`
- **Full Web Matrix:** [https://can-i-run-llm.jybzer.workers.dev](https://can-i-run-llm.jybzer.workers.dev)
- **Can I ? Central Hardware Hub:** [https://can-i.jybzer.workers.dev](https://can-i.jybzer.workers.dev)
- **3D Printer × Filament Compatibility:** [https://can-i-3d-print.jybzer.workers.dev](https://can-i-3d-print.jybzer.workers.dev)
- **Silent Mini-PC & Home Cloud Calculator:** [https://can-i-self-host.jybzer.workers.dev](https://can-i-self-host.jybzer.workers.dev)
- **Open-Source Repository (MIT):** [https://github.com/Jybzer/can-i-run-llm](https://github.com/Jybzer/can-i-run-llm)
`;
  writeFileSync(join(OUT_DIR, "README.md"), spaceReadme, "utf8");

  console.log(
    `✅ Prepared Hugging Face Static Space bundle in ${OUT_DIR} (${expanded} clean directory routes generated).`
  );
}

main();
