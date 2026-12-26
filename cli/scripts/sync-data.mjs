import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const rootDataDir = resolve(__dirname, "../../data");
const targetDataDir = resolve(__dirname, "../dist/data");

mkdirSync(targetDataDir, { recursive: true });

for (const filename of ["hardware.json", "models.json"]) {
  const src = resolve(rootDataDir, filename);
  const dest = resolve(targetDataDir, filename);
  if (!existsSync(src)) {
    throw new Error(`Missing required catalog file: ${src}`);
  }
  copyFileSync(src, dest);
}

console.log("📦 Embedded hardware.json & models.json into cli/dist/data/");
