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
      env?: Record<string, string | undefined>;
    }
  ).env;
  const nodeEnv =
    typeof process !== "undefined" && process.env ? process.env : undefined;

  const readVar = (key: string): string | undefined =>
    nodeEnv?.[key]?.trim() || metaEnv?.[key]?.trim() || undefined;

  const amazonDomain = readVar("PUBLIC_AMAZON_DOMAIN");

  return {
    runpodRef: readVar("PUBLIC_RUNPOD_REF_ID") ?? DEFAULT_PARTNER_IDS.runpodRef,
    runpodTemplateId:
      readVar("PUBLIC_RUNPOD_TEMPLATE_ID") ??
      DEFAULT_PARTNER_IDS.runpodTemplateId,
    amazonTag: readVar("PUBLIC_AMAZON_TAG") ?? DEFAULT_PARTNER_IDS.amazonTag,
    ...(amazonDomain ? { amazonDomain } : {}),
  };
}
