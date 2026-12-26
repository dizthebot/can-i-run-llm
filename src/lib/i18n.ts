import type { SiteLocale } from "../types/index.js";

export const LOCALE_STORAGE_KEY = "canirun_lang";

export function normalizeLocale(raw: string | null | undefined): SiteLocale | null {
  if (!raw) return null;
  const lower = raw.trim().toLowerCase();
  if (lower === "en" || lower.startsWith("en-")) return "en";
  if (lower === "fr" || lower.startsWith("fr-")) return "fr";
  return null;
}

export function getActiveLocale(): SiteLocale {
  if (typeof document !== "undefined") {
    const attr = normalizeLocale(document.documentElement.dataset["lang"]);
    if (attr) return attr;
  }
  return "fr";
}

export function formatUnitGb(locale: SiteLocale): string {
  return locale === "en" ? "GB" : "Go";
}

export function formatUnitGbps(locale: SiteLocale): string {
  return locale === "en" ? "GB/s" : "Go/s";
}

/**
 * Applies `locale` ("fr" | "en") across all DOM nodes annotated with `data-en`,
 * `data-en-placeholder`, `data-en-aria`, `data-en-label`, `data-en-style`, or `data-en-doc-title`,
 * using safe textContent and setAttribute calls exclusively (zero raw HTML DOM injection).
 */
export function applyDocumentLocale(
  locale: SiteLocale,
  options: { persist?: boolean; notify?: boolean } = {}
): void {
  if (typeof document === "undefined") return;
  const { persist = true, notify = true } = options;

  document.documentElement.dataset["lang"] = locale;
  document.documentElement.lang = locale;

  if (persist && typeof localStorage !== "undefined") {
    try {
      localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore private-browsing storage quota exceptions
    }
  }

  // 1. Update FR / EN header toggle buttons
  const toggleButtons = document.querySelectorAll<HTMLButtonElement>(
    "button[data-set-lang]"
  );
  toggleButtons.forEach((btn) => {
    const btnLang = btn.dataset["setLang"];
    const isActive = btnLang === locale;
    btn.dataset["active"] = isActive ? "true" : "false";
    btn.setAttribute("aria-pressed", isActive ? "true" : "false");
  });

  // 2. Swap textContent on [data-en] elements (capturing original FR text once)
  const textNodes = document.querySelectorAll<HTMLElement>("[data-en]");
  textNodes.forEach((el) => {
    const enVal = el.dataset["en"];
    if (enVal === undefined) return;
    if (el.dataset["fr"] === undefined) {
      el.dataset["fr"] = el.textContent ?? "";
    }
    el.textContent = locale === "en" ? enVal : (el.dataset["fr"] ?? "");
  });

  // 3. Swap optgroup / attribute labels [data-en-label]
  const labelNodes = document.querySelectorAll<HTMLElement>("[data-en-label]");
  labelNodes.forEach((el) => {
    const enLabel = el.dataset["enLabel"];
    if (enLabel === undefined) return;
    if (el.dataset["frLabel"] === undefined) {
      el.dataset["frLabel"] = el.getAttribute("label") ?? "";
    }
    el.setAttribute(
      "label",
      locale === "en" ? enLabel : (el.dataset["frLabel"] ?? "")
    );
  });

  // 4. Swap input placeholders [data-en-placeholder]
  const placeholderNodes = document.querySelectorAll<HTMLInputElement>(
    "[data-en-placeholder]"
  );
  placeholderNodes.forEach((el) => {
    const enPh = el.dataset["enPlaceholder"];
    if (enPh === undefined) return;
    if (el.dataset["frPlaceholder"] === undefined) {
      el.dataset["frPlaceholder"] = el.getAttribute("placeholder") ?? "";
    }
    el.setAttribute(
      "placeholder",
      locale === "en" ? enPh : (el.dataset["frPlaceholder"] ?? "")
    );
  });

  // 5. Swap aria-labels [data-en-aria]
  const ariaNodes = document.querySelectorAll<HTMLElement>("[data-en-aria]");
  ariaNodes.forEach((el) => {
    const enAria = el.dataset["enAria"];
    if (enAria === undefined) return;
    if (el.dataset["frAria"] === undefined) {
      el.dataset["frAria"] = el.getAttribute("aria-label") ?? "";
    }
    el.setAttribute(
      "aria-label",
      locale === "en" ? enAria : (el.dataset["frAria"] ?? "")
    );
  });

  // 6. Swap responsive table CSS custom properties [data-en-style]
  const styleNodes = document.querySelectorAll<HTMLElement>("[data-en-style]");
  styleNodes.forEach((el) => {
    const enStyle = el.dataset["enStyle"];
    if (enStyle === undefined) return;
    if (el.dataset["frStyle"] === undefined) {
      el.dataset["frStyle"] = el.getAttribute("style") ?? "";
    }
    el.setAttribute(
      "style",
      locale === "en" ? enStyle : (el.dataset["frStyle"] ?? "")
    );
  });

  // 7. Swap document.title if annotated on main [data-en-doc-title]
  const titleHolder = document.querySelector<HTMLElement>("[data-en-doc-title]");
  if (titleHolder) {
    const enTitle = titleHolder.dataset["enDocTitle"];
    if (enTitle) {
      if (titleHolder.dataset["frDocTitle"] === undefined) {
        titleHolder.dataset["frDocTitle"] = document.title;
      }
      document.title =
        locale === "en" ? enTitle : (titleHolder.dataset["frDocTitle"] ?? document.title);
    }
  }

  if (notify && typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent("canirun:langchange", { detail: { locale } })
    );
  }
}
