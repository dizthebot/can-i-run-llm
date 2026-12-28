# ⚡ Can I Run This LLM? (`can-i-run-this-llm`)

<p align="center">
  <a href="https://can-i-run-llm.jybzer.workers.dev">
    <img src="public/og-banner.jpg" alt="Can I Run This LLM? — VRAM, GQA/MLA KV-Cache & Memory Bandwidth Matrix" width="100%" />
  </a>
</p>

<p align="center">
  <a href="https://can-i-run-llm.jybzer.workers.dev"><img src="https://can-i.jybzer.workers.dev/api/badge.svg?lab=llm&label=Can+I+Run+This+LLM&status=4K+%E2%86%92+128K+Matrix&tier=ok" alt="Live Simulator" /></a>
  <a href="https://can-i.jybzer.workers.dev"><img src="https://can-i.jybzer.workers.dev/api/badge.svg?lab=llm&label=Can+I+%3F+Portal&status=3+Tech+Labs&tier=info" alt="Can I Portal" /></a>
  <a href="https://huggingface.co/spaces/Jybze/can-i-run-this-llm"><img src="https://img.shields.io/badge/%F0%9F%A4%97%20Hugging%20Face-Space-ffd21e?style=flat-square&labelColor=1e293b" alt="Hugging Face Space" /></a>
  <a href="https://www.npmjs.com/package/can-i-run-this-llm"><img src="https://img.shields.io/npm/v/can-i-run-this-llm?style=flat-square&color=10b981&label=npx%20can-i-run-this-llm" alt="npm version" /></a>
  <a href="https://github.com/Jybzer/can-i-run-llm/actions/workflows/daily-update.yml"><img src="https://github.com/Jybzer/can-i-run-llm/actions/workflows/daily-update.yml/badge.svg" alt="Daily Hugging Face Sync" /></a>
</p>

Deterministic physics-based **VRAM, GQA / DeepSeek MLA KV-Cache & Memory Bandwidth (`tok/s`)** calculator for **60 open-weights LLMs × 63 GPUs / Apple Silicon Macs / CPUs** across **8 GGUF quantizations** — paired with a zero-dependency local hardware CLI detector (Bilingual **EN / FR**).

👉 **Interactive Web Matrix (4K → 128K Context):** **[https://can-i-run-llm.jybzer.workers.dev](https://can-i-run-llm.jybzer.workers.dev)** · **🤗 Hugging Face Space Mirror:** **[https://huggingface.co/spaces/Jybze/can-i-run-this-llm](https://huggingface.co/spaces/Jybze/can-i-run-this-llm)**

---

## 🚀 Quick Start — Zero-Install Local Hardware CLI

Detect your local **NVIDIA / AMD / Intel GPU**, **Apple Silicon Unified Memory**, or **System CPU/RAM** and get ready-to-run `ollama` & `llama-cli` commands in 1 second:

```bash
npx can-i-run-this-llm
```

```bash
# Custom quantization & 32K context window
npx can-i-run-this-llm --quant=Q5_K_M --context=32768

# Inspect a specific LLM across all quantizations on your machine
npx can-i-run-this-llm --model=qwen3-32b

# Simulate another GPU or Mac before buying
npx can-i-run-this-llm --gpu=mac-mini-m4-pro-48gb

# Machine-readable JSON output for scripts / CI
npx can-i-run-this-llm --json
```

---

## 🔬 Why Another LLM Calculator? (Real Hardware & KV-Cache Physics)

Naive `params × bits / 8` calculators break badly at `32K–128K` context lengths, on Mixture-of-Experts models, and on macOS unified memory. **Can I Run This LLM?** parses raw Hugging Face `config.json` tensors and models real OS/driver constraints:

1. **Apple Silicon `iogpu.wired_limit_mb` Reality:** Enforces macOS's actual default Metal wired memory ceiling (~72–75% of unified memory + OS reserve `>= 4.5 GB`) instead of assuming 100% of unified RAM is GPU-allocatable — and outputs the exact `sudo sysctl iogpu.wired_limit_mb=...` command whenever raising the wired cap rescues a model from CPU swap.
2. **Exact GQA, MQA & DeepSeek MLA KV-Cache Math:** Computes layer-accurate KV-cache footprints from `num_hidden_layers`, `num_key_value_heads` (with MHA fallback to `num_attention_heads`), multimodal `text_config`, and **DeepSeek Multi-head Latent Attention** (`kv_lora_rank + qk_rope_head_dim`), across `FP16`, `Q8_0`, and `Q4_0` KV-cache quantization (`-ctk/-ctv` & `OLLAMA_KV_CACHE_TYPE`).
3. **MoE Split Physics (Total VRAM vs Active Bandwidth):** Models like `Qwen3-30B-A3B`, `Mixtral 8x7B`, and `DeepSeek-V3` require **all** expert weights resident in VRAM (`total_parameters_b`) while token generation speed (`tok/s`) scales with **active** expert bytes per token (`active_parameters_b`) divided by memory bandwidth.
4. **Daily Autonomous Hugging Face Sync:** GitHub Actions queries the Hugging Face Hub daily at `03:17 UTC`, resolves gated `config.json` architectures via public mirrors without requiring tokens, runs 5 verification & security test suites, rebuilds 862 static pages on Cloudflare Edge, and notifies IndexNow.

---

## 📊 Popular Direct Hardware × Model Benchmarks

- [Llama 3.1 8B Instruct on NVIDIA RTX 3060 12GB](https://can-i-run-llm.jybzer.workers.dev/run/llama-3-1-8b-instruct-on-rtx-3060-12gb)
- [Qwen3 32B on NVIDIA RTX 4090 24GB](https://can-i-run-llm.jybzer.workers.dev/run/qwen3-32b-on-rtx-4090-24gb)
- [Qwen3 30B-A3B (MoE) on Apple Mac Mini M4 16GB](https://can-i-run-llm.jybzer.workers.dev/run/qwen3-30b-a3b-on-mac-mini-m4-16gb)
- [Llama 3.3 70B Instruct on MacBook Pro M4 Max 64GB](https://can-i-run-llm.jybzer.workers.dev/run/llama-3-3-70b-instruct-on-macbook-pro-m4-max-64gb)
- [DeepSeek R1 Distill Qwen 32B on NVIDIA RTX 5090 32GB](https://can-i-run-llm.jybzer.workers.dev/run/deepseek-r1-distill-qwen-32b-on-rtx-5090-32gb)

---

## 🇫🇷 Architecture & Commandes Locales (Français)

- **`data/hardware.json`** : 63 profils matériels (NVIDIA RTX 50/40/30, AMD Radeon, Intel Arc, Workstation, Apple Silicon M2/M3/M4, AMD Strix Halo, PC portables sans GPU dédié `8/16/32 Go`).
- **`scripts/sync-models.ts`** : Pipeline ETL Hugging Face Hub avec gestion RFC `ratelimit` et miroirs publics pour dépôts *gated*.
- **`src/` & `public/_headers`** : Astro 7 + Tailwind CSS v4 (862 pages statiques sur Cloudflare Workers Static Assets, CSP/HSTS/anti-XSS stricts).
- **`cli/`** : Package autonome zéro dépendance (`npx can-i-run-this-llm`, publié avec provenance cryptographique SLSA via GitHub Actions).

```bash
npm install
npm audit               # 0 vulnérabilité
npm run sync:models     # Synchronise data/models.json depuis Hugging Face
npm run build:cli       # Compile le CLI autonome dans cli/dist/
npm run cli             # Détecte votre GPU/Mac/CPU local
npm run typecheck       # Vérification TypeScript stricte (Web + CLI)
npm run build           # Génère les 862 pages statiques dans dist/
npm run test:all        # Exécute les 5 suites de tests (Math, Sync, UI, CLI, Sécurité & Liens)
npm run seo:indexnow    # Pousse instantanément les 861 URLs vers Bing, DuckDuckGo & ChatGPT Search
```

## 📄 License

Released under the [MIT License](LICENSE).
