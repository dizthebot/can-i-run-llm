# Can I Run This LLM? (`can-i-run-llm`)

Matrice programmatique et calculateur physique de compatibilité **VRAM, KV-Cache (GQA / MQA / DeepSeek MLA) & Bande Passante Mémoire (tokens/s)** pour les LLMs open-weights, conçu pour tourner à **0,00 €** sur **Cloudflare Pages** + **GitHub Actions**.

## Architecture

- **`data/hardware.json`** : 63 profils matériels couvrant les GPU dédiés (NVIDIA RTX 50/40/30, AMD Radeon, Intel Arc, Workstation), les architectures unifiées (Apple Silicon M2/M3/M4 avec limite macOS `iogpu.wired_limit_mb` ~72-75 %, AMD Strix Halo, NVIDIA DGX Spark) **et les PC portables / fixes sans GPU dédié** (`8 Go`, `16 Go`, `32 Go` en mode CPU / iGPU partagé).
- **`scripts/sync-models.ts`** : Pipeline ETL interrogeant l'API Hugging Face Hub (validation stricte des identifiants `owner/repo` et fallback automatique sur miroirs publics pour les `config.json` *gated* sans besoin de `HF_TOKEN`).
- **`src/` & `public/_headers`** : Site statique Astro + Tailwind CSS v4 générant 862 pages statiques (`/` simulateur temps réel, `/404`, 60 fiches `/models/[slug]`, top `MAX_CROSS_PAGES = 800` `/run/[model]-on-[hardware]`, `sitemap-index.xml`) protégées par en-têtes Edge **CSP, HSTS, X-Frame-Options et échappement anti-XSS JSON-in-HTML**.
- **`.github/workflows/daily-update.yml`** : Cron quotidien (03h17 UTC) synchronisant les nouveaux modèles Hugging Face, validant les 5 suites de tests + intégrité des liens internes avant tout commit.
- **`cli/`** : Package autonome zéro dépendance (`npx can-i-run-this-llm`) détectant le GPU, Mac ou processeur local (`execFileSync` sans shell) sous Windows, macOS et Linux.

## Commandes Locales

```bash
npm install
npm audit               # 0 vulnérabilité (overrides de sécurité verrouillés)
npm run sync:models     # Met à jour data/models.json depuis Hugging Face
npm run build:cli       # Compile le CLI autonome dans cli/dist/
npm run cli             # Détecte votre GPU/Mac/CPU local et affiche les LLMs compatibles
npm run typecheck       # Vérification TypeScript stricte (Web + CLI)
npm run build           # Génère les 862 pages statiques dans dist/
npm run test:all        # Exécute les 5 suites de tests (Math, Sync, UI, CLI, Sécurité & Liens)
npm run seo:indexnow    # Pousse instantanément les 861 URLs vers Bing, DuckDuckGo & ChatGPT Search
```

## Déploiement Gratuit (Cloudflare Workers Static Assets / Pages — 0 €)

1. Connectez votre dépôt GitHub `can-i-run-llm` sur **Cloudflare Workers & Pages**.
2. Paramètres de build :
   - **Cloudflare Workers (Static Assets — recommandé)** : `Build command` = `npm run build` et `Deploy command` = `npx wrangler deploy` (piloté par `wrangler.jsonc` en mode 100 % statique, zéro invocation CPU facturée).
   - **Cloudflare Pages** : `Build command` = `npm run build` et `Build output directory` = `dist`.
3. Variables d'environnement optionnelles (monétisation affiliée) :
   - `PUBLIC_SITE_URL` : `https://can-i-run-llm.j-regnier3107.workers.dev` (ou votre domaine personnalisé)
   - `PUBLIC_RUNPOD_REF_ID` : votre identifiant affilié RunPod
   - `PUBLIC_RUNPOD_TEMPLATE_ID` : identifiant de votre template RunPod Ollama/vLLM
   - `PUBLIC_AMAZON_TAG` : votre tag Amazon Partenaires (ex. `votresite-20`)

## Publication du CLI Aimant à Trafic sur npm (0 €)

```bash
npm run build:cli
cd cli
npm publish --access public
```
