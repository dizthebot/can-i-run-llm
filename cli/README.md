# `can-i-run-this-llm` (CLI)

Zero-dependency local hardware detector that reads your **NVIDIA / AMD / Intel GPU**, **Apple Silicon Unified Memory** (`iogpu.wired_limit_mb` aware), or **System CPU/RAM** and lists the top open-weights LLMs (**Llama, Qwen, DeepSeek, Gemma, Mistral**) that run smoothly on your machine.

## Quick Start (Zero Install)

```bash
npx can-i-run-this-llm
```

## Options

```bash
# Test a specific quantization and 32K context window on your machine
npx can-i-run-this-llm --quant=Q5_K_M --context=32768

# Inspect a specific model
npx can-i-run-this-llm --model=qwen3-32b

# Simulate another GPU or Mac before buying
npx can-i-run-this-llm --gpu=mac-mini-m4-pro-48gb

# Machine-readable JSON output
npx can-i-run-this-llm --json
```

## Full Interactive 4K–128K Simulator

Explore all **63 GPUs/Macs/CPUs × 60 LLMs × 8 GGUF Quantizations** online:
👉 **[https://can-i-run-llm.j-regnier3107.workers.dev](https://can-i-run-llm.j-regnier3107.workers.dev)**
