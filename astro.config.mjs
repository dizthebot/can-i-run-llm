import { defineConfig } from "astro/config";
import sitemap from "@astrojs/sitemap";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL ?? "https://can-i-run-llm.jybzer.workers.dev",
  output: "static",
  trailingSlash: "never",
  build: {
    format: "file",
  },
  integrations: [
    sitemap({
      changefreq: "weekly",
      priority: 0.8,
      lastmod: new Date(),
      filter: (page) =>
        !page.endsWith("/404") &&
        !page.endsWith("/404/") &&
        !page.endsWith("/404.html") &&
        !page.includes("/download-pack"),
    }),
  ],
  vite: {
    plugins: [tailwindcss()],
  },
});
