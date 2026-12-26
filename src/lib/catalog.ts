import hardwareJson from "../../data/hardware.json";
import modelsJson from "../../data/models.json";
import type { HardwareSpec, LlmModelSpec } from "../types/index.js";
import {
  type CrossPagePair,
  MAX_CROSS_PAGES,
  selectTopCrossPages,
} from "./calculator.js";
import {
  DEFAULT_PARTNER_IDS,
  type PartnerIds,
  buildCrossPairSlug,
} from "./commands.js";

export const HARDWARE_CATALOG: readonly HardwareSpec[] = [
  ...(hardwareJson as HardwareSpec[]),
].sort((a, b) => a.popularity_rank - b.popularity_rank);

export const MODELS_CATALOG: readonly LlmModelSpec[] = [
  ...(modelsJson as LlmModelSpec[]),
].sort((a, b) => b.popularity_score - a.popularity_score);

export const TOP_CROSS_PAGES: readonly CrossPagePair[] = selectTopCrossPages(
  MODELS_CATALOG,
  HARDWARE_CATALOG,
  MAX_CROSS_PAGES
);

export const INDEXED_CROSS_SLUGS: ReadonlySet<string> = new Set(
  TOP_CROSS_PAGES.map((pair) =>
    buildCrossPairSlug(pair.model.slug, pair.hardware.slug)
  )
);

export function getPairHref(modelSlug: string, hardwareSlug: string): string {
  const pairSlug = buildCrossPairSlug(modelSlug, hardwareSlug);
  if (INDEXED_CROSS_SLUGS.has(pairSlug)) {
    return `/run/${pairSlug}`;
  }
  return `/#model=${encodeURIComponent(modelSlug)}&hw=${encodeURIComponent(hardwareSlug)}`;
}

export function getPartnerIdsFromEnv(): PartnerIds {
  const metaEnv = (
    import.meta as unknown as {
      env?: {
        PUBLIC_RUNPOD_REF_ID?: string;
        PUBLIC_RUNPOD_TEMPLATE_ID?: string;
        PUBLIC_AMAZON_TAG?: string;
        PUBLIC_AMAZON_DOMAIN?: string;
      };
    }
  ).env;
  const nodeEnv =
    typeof process !== "undefined" && process.env ? process.env : undefined;

  const runpodRef =
    nodeEnv?.["PUBLIC_RUNPOD_REF_ID"]?.trim() ||
    metaEnv?.PUBLIC_RUNPOD_REF_ID?.trim() ||
    DEFAULT_PARTNER_IDS.runpodRef;
  const runpodTemplateId =
    nodeEnv?.["PUBLIC_RUNPOD_TEMPLATE_ID"]?.trim() ||
    metaEnv?.PUBLIC_RUNPOD_TEMPLATE_ID?.trim() ||
    DEFAULT_PARTNER_IDS.runpodTemplateId;
  const amazonTag =
    nodeEnv?.["PUBLIC_AMAZON_TAG"]?.trim() ||
    metaEnv?.PUBLIC_AMAZON_TAG?.trim() ||
    DEFAULT_PARTNER_IDS.amazonTag;
  const amazonDomain =
    nodeEnv?.["PUBLIC_AMAZON_DOMAIN"]?.trim() ||
    metaEnv?.PUBLIC_AMAZON_DOMAIN?.trim() ||
    undefined;

  return {
    runpodRef,
    runpodTemplateId,
    amazonTag,
    ...(amazonDomain ? { amazonDomain } : {}),
  };
}
