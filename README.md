# Can I Run This LLM? (`can-i-run-llm`)

Matrice programmatique et calculateur physique de compatibilité **VRAM, KV-Cache (GQA / MQA / DeepSeek MLA) & Bande Passante Mémoire (tokens/s)** pour les LLMs open-weights, conçu pour tourner à **0,00 €** sur **Cloudflare Pages** + **GitHub Actions**.

## Architecture

- **`data/hardware.json`** : 60 GPU dédiés (NVIDIA RTX 50/40/30, AMD Radeon, Intel Arc, Workstation) et architectures unifiées (Apple Silicon M2/M3/M4 avec limite macOS `iogpu.wired_limit_mb` ~72-75 %, AMD Strix Halo, NVIDIA DGX Spark).
- **`scripts/sync-models.ts`** : Pipeline ETL interrogeant l'API Hugging Face Hub (avec fallback automatique sur miroirs publics pour les `config.json` *gated* sans besoin de `HF_TOKEN`).
- **`src/`** : Site statique Astro + Tailwind CSS v4 générant le simulateur temps réel (`/`), les 60 fiches modèles (`/models/[slug]`), le top `MAX_CROSS_PAGES = 800` des rapports croisés (`/run/[model]-on-[hardware]`) et le `sitemap-index.xml`.
- **`.github/workflows/daily-update.yml`** : Cron quotidien (03h17 UTC) synchronisant les nouveaux modèles Hugging Face et déclenchant le redéploiement Cloudflare Pages uniquement lors de changements sémantiques.
- **`cli/`** : Package autonome zéro dépendance (`npx can-i-run-llm`) détectant le GPU ou Mac local sous Windows, macOS et Linux.

## Commandes Locales

```bash
npm install
npm run sync:models     # Met à jour data/models.json depuis Hugging Face
npm run build:cli       # Compile le CLI autonome dans cli/dist/
npm run cli             # Détecte votre GPU/Mac local et affiche les LLMs compatibles
npm run typecheck       # Vérification TypeScript stricte (Web + CLI)
npm run test:all        # Exécute les 4 suites de tests (Lot 1 à Lot 4)
npm run build           # Génère les 861 pages statiques dans dist/
```

## Déploiement Gratuit (Cloudflare Pages — 0 €)

1. Connectez votre dépôt GitHub `can-i-run-llm` sur **Cloudflare Pages**.
2. Paramètres de build :
   - **Build command** : `npm run build`
   - **Build output directory** : `dist`
3. Variables d'environnement optionnelles (monétisation affiliée) :
   - `PUBLIC_SITE_URL` : `https://can-i-run-llm.pages.dev` (ou votre domaine personnalisé)
   - `PUBLIC_RUNPOD_REF_ID` : votre identifiant affilié RunPod
   - `PUBLIC_RUNPOD_TEMPLATE_ID` : identifiant de votre template RunPod Ollama/vLLM
   - `PUBLIC_AMAZON_TAG` : votre tag Amazon Partenaires (ex. `votresite-20`)

## Publication du CLI Aimant à Trafic sur npm (0 €)

```bash
npm run build:cli
cd cli
npm publish --access public
```
