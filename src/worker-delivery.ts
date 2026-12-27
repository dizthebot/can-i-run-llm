export interface WorkerEnv {
  ASSETS?: {
    fetch: (req: Request) => Promise<Response>;
  };
  /** Read-only Stripe Restricted Key (rk_live_... or rk_test_...) with Checkout Sessions: Read */
  STRIPE_RESTRICTED_KEY?: string;
  /** Read-only Fine-Grained GitHub PAT scoped strictly to Jybzer/can-i-run-llm-private Contents: Read */
  PRIVATE_PACK_GH_TOKEN?: string;
  /** Optional Stripe Payment Link ID (plink_...) to pin delivery to a specific payment link */
  STRIPE_PACK_PAYMENT_LINK_ID?: string;
  /** Optional override for private pack raw URL */
  PRIVATE_PACK_RAW_URL?: string;
  /** Runtime public Stripe Payment Link for the 14,90 € Starter Pack */
  PUBLIC_STARTER_PACK_URL?: string;
  /** Runtime public Stripe Payment Link for the 49 €/month Sponsor Slot */
  PUBLIC_SPONSOR_CHECKOUT_URL?: string;
}

export interface StripeCheckoutSessionPayload {
  id?: string;
  object?: string;
  mode?: string;
  status?: string;
  payment_status?: string;
  amount_total?: number | null;
  livemode?: boolean;
  payment_link?: string | null;
  customer_details?: {
    email?: string | null;
  } | null;
}

const DEFAULT_PRIVATE_PACK_RAW_URL =
  "https://raw.githubusercontent.com/Jybzer/can-i-run-llm-private/main/private-product-pack/Pack-IA-Privee-Cle-En-Main-v1.zip";

const STRICT_NO_STORE_HEADERS: Readonly<Record<string, string>> = {
  "Cache-Control": "private, no-store, no-cache, max-age=0",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow, noarchive",
  "Referrer-Policy": "no-referrer",
};

function sanitizeConfiguredHttpsUrl(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function resolveCheckoutRedirectUrl(
  target: string | null | undefined,
  env: Pick<WorkerEnv, "PUBLIC_STARTER_PACK_URL" | "PUBLIC_SPONSOR_CHECKOUT_URL">
): string | null {
  if (target === "pack") {
    return sanitizeConfiguredHttpsUrl(env.PUBLIC_STARTER_PACK_URL);
  }
  if (target === "sponsor") {
    return sanitizeConfiguredHttpsUrl(env.PUBLIC_SPONSOR_CHECKOUT_URL);
  }
  return null;
}

export function isValidStripeSessionId(raw: string | null | undefined): raw is string {
  if (!raw) return false;
  return /^cs_(?:live|test)_[A-Za-z0-9]{16,128}$/.test(raw.trim());
}

export function maskCustomerEmail(email: string | null | undefined): string | null {
  if (!email || !email.includes("@")) return null;
  const [local, domain] = email.trim().split("@");
  if (!local || !domain) return null;
  const prefix = local.slice(0, Math.min(2, local.length));
  return `${prefix}***@${domain}`;
}

export function evaluateStripeSessionEligibility(
  session: StripeCheckoutSessionPayload,
  expectedPaymentLinkId?: string
): { eligible: boolean; reason?: string } {
  if (session.object !== "checkout.session") {
    return { eligible: false, reason: "invalid_object" };
  }
  if (session.mode !== "payment") {
    return { eligible: false, reason: "wrong_checkout_mode" };
  }
  if (session.status !== "complete") {
    return { eligible: false, reason: "session_incomplete" };
  }
  if (
    session.payment_status !== "paid" &&
    session.payment_status !== "no_payment_required"
  ) {
    return { eligible: false, reason: "unpaid" };
  }
  if (
    session.payment_status === "paid" &&
    typeof session.amount_total === "number" &&
    session.amount_total < 1000
  ) {
    return { eligible: false, reason: "underpaid_amount" };
  }
  const pinnedLink = expectedPaymentLinkId?.trim();
  if (pinnedLink && session.payment_link !== pinnedLink) {
    return { eligible: false, reason: "wrong_payment_link" };
  }
  return { eligible: true };
}

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...STRICT_NO_STORE_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

async function fetchStripeSession(
  sessionId: string,
  stripeKey: string
): Promise<{ ok: boolean; status: number; session: StripeCheckoutSessionPayload | null }> {
  const endpoint = `https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`;
  const res = await fetch(endpoint, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${stripeKey}`,
      Accept: "application/json",
    },
  });
  if (!res.ok) {
    return { ok: false, status: res.status, session: null };
  }
  const data = (await res.json()) as StripeCheckoutSessionPayload;
  return { ok: true, status: 200, session: data };
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const url = new URL(request.url);

    if (!url.pathname.startsWith("/api/")) {
      if (env.ASSETS) {
        return env.ASSETS.fetch(request);
      }
      return new Response("Not Found", { status: 404 });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
    }

    if (url.pathname === "/api/checkout") {
      const target = url.searchParams.get("target")?.trim();
      if (target !== "pack" && target !== "sponsor") {
        return jsonResponse({ ok: false, error: "invalid_checkout_target" }, 400);
      }
      const checkoutDest = resolveCheckoutRedirectUrl(target, env);
      if (!checkoutDest) {
        return new Response(null, {
          status: 302,
          headers: {
            ...STRICT_NO_STORE_HEADERS,
            Location: new URL("/legal", url.origin).toString(),
          },
        });
      }
      return new Response(null, {
        status: 302,
        headers: {
          ...STRICT_NO_STORE_HEADERS,
          Location: checkoutDest,
        },
      });
    }

    if (request.method !== "GET") {
      return jsonResponse({ ok: false, error: "method_not_allowed" }, 405);
    }

    if (
      url.pathname !== "/api/verify-pack" &&
      url.pathname !== "/api/claim-pack"
    ) {
      return jsonResponse({ ok: false, error: "not_found" }, 404);
    }

    const rawSessionId = url.searchParams.get("session_id")?.trim();
    if (!isValidStripeSessionId(rawSessionId)) {
      return jsonResponse({ ok: false, error: "invalid_session_id" }, 400);
    }

    const stripeKey = env.STRIPE_RESTRICTED_KEY?.trim();
    const ghToken = env.PRIVATE_PACK_GH_TOKEN?.trim();
    if (!stripeKey || !ghToken) {
      return jsonResponse(
        {
          ok: false,
          error: "delivery_not_configured",
          missingStripeKey: !stripeKey,
          missingVaultToken: !ghToken,
        },
        503
      );
    }

    let stripeLookup: Awaited<ReturnType<typeof fetchStripeSession>>;
    try {
      stripeLookup = await fetchStripeSession(rawSessionId, stripeKey);
    } catch {
      return jsonResponse({ ok: false, error: "stripe_unreachable" }, 502);
    }

    if (!stripeLookup.ok || !stripeLookup.session) {
      return jsonResponse({ ok: false, error: "session_not_found" }, 404);
    }

    const check = evaluateStripeSessionEligibility(
      stripeLookup.session,
      env.STRIPE_PACK_PAYMENT_LINK_ID
    );
    if (!check.eligible) {
      return jsonResponse(
        { ok: false, error: check.reason ?? "ineligible" },
        402
      );
    }

    if (url.pathname === "/api/verify-pack") {
      return jsonResponse({
        ok: true,
        livemode: Boolean(stripeLookup.session.livemode),
        customerEmail: maskCustomerEmail(
          stripeLookup.session.customer_details?.email
        ),
      });
    }

    // /api/claim-pack -> Stream verified private ZIP from private GitHub vault
    const packUrl = env.PRIVATE_PACK_RAW_URL?.trim() || DEFAULT_PRIVATE_PACK_RAW_URL;
    let parsedPackUrl: URL;
    try {
      parsedPackUrl = new URL(packUrl);
    } catch {
      return jsonResponse({ ok: false, error: "invalid_vault_url" }, 500);
    }
    if (
      parsedPackUrl.protocol !== "https:" ||
      parsedPackUrl.hostname !== "raw.githubusercontent.com"
    ) {
      return jsonResponse({ ok: false, error: "untrusted_vault_host" }, 500);
    }

    const vaultRes = await fetch(parsedPackUrl.toString(), {
      method: "GET",
      headers: {
        Authorization: `Bearer ${ghToken}`,
        Accept: "application/octet-stream",
        "User-Agent": "can-i-run-llm-delivery-worker/1.0",
      },
    });

    if (!vaultRes.ok || !vaultRes.body) {
      return jsonResponse({ ok: false, error: "vault_fetch_failed" }, 502);
    }

    return new Response(vaultRes.body, {
      status: 200,
      headers: {
        ...STRICT_NO_STORE_HEADERS,
        "Content-Type": "application/zip",
        "Content-Disposition":
          'attachment; filename="Pack-IA-Privee-Cle-En-Main-v1.zip"',
      },
    });
  },
};
