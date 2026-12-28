# can-i-run-this-llm — Local LLM VRAM, Apple Silicon & GGUF Speed Detector CLI

[![Can I Run This LLM?](https://can-i.jybzer.workers.dev/api/badge.svg?lab=llm&label=Can+I+Run+This+LLM&status=4K+%E2%86%92+128K+Matrix&tier=ok)](https://can-i-run-llm.jybzer.workers.dev)
[![Can I ? Tech Portal](https://can-i.jybzer.workers.dev/api/badge.svg?lab=llm&label=Can+I+%3F+Portal&status=3+Tech+Labs&tier=info)](https://can-i.jybzer.workers.dev)

Zero-dependency local hardware detector that reads your **NVIDIA / AMD / Intel GPU**, **Apple Silicon Unified Memory** (`iogpu.wired_limit_mb` aware), or **System CPU/RAM** and lists the top open-weights LLMs (**Llama, Qwen, DeepSeek, Gemma, Mistral**) that run smoothly on your machine.

🌐 **Interactive 4K–128K Matrix (63 GPUs/Macs × 60 LLMs × 8 GGUF Quants):** [https://can-i-run-llm.jybzer.workers.dev](https://can-i-run-llm.jybzer.workers.dev)

---

## Quick Start (Zero Install)

```bash
npx can-i-run-this-llm
```

## Options

```bash
# Test a specific quantization and 32K context window on your machine
npx can-i-run-this-llm --quant=Q5_K_M --context=32768

# Inspect a specific model across quantizations
npx can-i-run-this-llm --model=qwen3-32b

# Simulate another GPU or Mac before buying
npx can-i-run-this-llm --gpu=mac-mini-m4-pro-48gb

# Machine-readable JSON output for scripts / CI
npx can-i-run-this-llm --json
```

---

## Web Directories & Free Tools

- **Interactive VRAM, GQA/MLA KV-Cache & `tok/s` Simulator:** [https://can-i-run-llm.jybzer.workers.dev](https://can-i-run-llm.jybzer.workers.dev)
- **All GPUs & Apple Silicon Macs Directory:** [https://can-i-run-llm.jybzer.workers.dev/hardware](https://can-i-run-llm.jybzer.workers.dev/hardware)
- **All Open-Weights LLMs Directory:** [https://can-i-run-llm.jybzer.workers.dev/models](https://can-i-run-llm.jybzer.workers.dev/models)
- **Free Embeddable Widget & Dynamic `.SVG` Badge Generator:** [https://can-i-run-llm.jybzer.workers.dev/embed](https://can-i-run-llm.jybzer.workers.dev/embed)
- **Can I ? Central Hardware Compatibility Search:** [https://can-i.jybzer.workers.dev](https://can-i.jybzer.workers.dev)

## License

MIT
