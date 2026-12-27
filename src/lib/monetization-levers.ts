export interface StarterPackConfig {
  /** Direct LemonSqueezy / Stripe checkout URL when configured */
  checkoutUrl: string | null;
  priceFr: string;
  priceEn: string;
}

export interface SponsorSlotConfig {
  /** Active paid sponsor (renders their offer when both name and url are set) */
  activeSponsor: {
    name: string;
    taglineFr: string;
    taglineEn: string;
    url: string;
    ctaFr: string;
    ctaEn: string;
  } | null;
  /** Self-serve Stripe / LemonSqueezy subscription checkout link (€49/mo) */
  selfServeCheckoutUrl: string | null;
  monthlyPriceFr: string;
  monthlyPriceEn: string;
  contactEmail: string;
}

function readPublicEnv(key: string): string | undefined {
  const nodeEnv =
    typeof process !== "undefined" && process.env ? process.env : undefined;
  const metaEnv = (
    import.meta as unknown as {
      env?: Record<string, string | undefined>;
    }
  ).env;
  const raw = nodeEnv?.[key]?.trim() || metaEnv?.[key]?.trim();
  return raw && raw.length > 0 ? raw : undefined;
}

export function sanitizeHttpsUrl(candidate: string | undefined): string | null {
  if (!candidate) return null;
  if (/[\u0000-\u001F\u007F]/.test(candidate)) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:") {
      return null;
    }
    // Reject embedded credentials (https://user:pass@host) against phishing / spoofing
    if (parsed.username || parsed.password) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizeContactEmail(
  candidate: string | undefined,
  fallback = "canirunllm@duck.com"
): string {
  if (!candidate) return fallback;
  const trimmed = candidate.trim();
  if (/^[a-zA-Z0-9._%+-]{1,64}@[a-zA-Z0-9.-]{1,190}\.[a-zA-Z]{2,24}$/.test(trimmed)) {
    return trimmed;
  }
  return fallback;
}

export function getStarterPackConfigFromEnv(
  overrides?: Partial<Record<string, string>>
): StarterPackConfig {
  const pick = (k: string): string | undefined =>
    overrides?.[k]?.trim() || readPublicEnv(k);

  return {
    checkoutUrl: sanitizeHttpsUrl(pick("PUBLIC_STARTER_PACK_URL")),
    priceFr: pick("PUBLIC_STARTER_PACK_PRICE_FR") ?? "14,90 €",
    priceEn: pick("PUBLIC_STARTER_PACK_PRICE_EN") ?? "$15",
  };
}

export function getSponsorSlotConfigFromEnv(
  overrides?: Partial<Record<string, string>>
): SponsorSlotConfig {
  const pick = (k: string): string | undefined =>
    overrides?.[k]?.trim() || readPublicEnv(k);

  const sponsorName = pick("PUBLIC_SPONSOR_NAME");
  const sponsorUrl = sanitizeHttpsUrl(pick("PUBLIC_SPONSOR_URL"));

  const activeSponsor =
    sponsorName && sponsorUrl
      ? {
          name: sponsorName,
          taglineFr:
            pick("PUBLIC_SPONSOR_TAGLINE_FR") ??
            "Outil IA recommandé pour gagner du temps au quotidien.",
          taglineEn:
            pick("PUBLIC_SPONSOR_TAGLINE_EN") ??
            "Recommended AI tool to save hours every week.",
          url: sponsorUrl,
          ctaFr: pick("PUBLIC_SPONSOR_CTA_FR") ?? "Découvrir →",
          ctaEn: pick("PUBLIC_SPONSOR_CTA_EN") ?? "Learn more →",
        }
      : null;

  return {
    activeSponsor,
    selfServeCheckoutUrl: sanitizeHttpsUrl(
      pick("PUBLIC_SPONSOR_CHECKOUT_URL")
    ),
    monthlyPriceFr: pick("PUBLIC_SPONSOR_PRICE_FR") ?? "49 €/mois",
    monthlyPriceEn: pick("PUBLIC_SPONSOR_PRICE_EN") ?? "€49/mo",
    contactEmail: sanitizeContactEmail(pick("PUBLIC_SPONSOR_CONTACT_EMAIL")),
  };
}
