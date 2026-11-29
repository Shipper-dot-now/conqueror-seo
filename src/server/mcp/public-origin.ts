function firstHeaderValue(value: string | null) {
  return value?.split(",")[0]?.trim() || null;
}

function getForwardedProtocol(request: Request) {
  const protocol = firstHeaderValue(request.headers.get("x-forwarded-proto"));
  return protocol === "http" || protocol === "https" ? protocol : null;
}

export function getPublicOrigin(request: Request) {
  const url = new URL(request.url);
  if (url.protocol === "https:") {
    return url.origin;
  }

  const protocol = getForwardedProtocol(request);
  if (!protocol) {
    return url.origin;
  }

  // A proxy that rewrites the host announces it in x-forwarded-host. Plenty do
  // not: cloudflared's quick tunnels send x-forwarded-proto and pass the tunnel
  // hostname straight through as Host, with no x-forwarded-host at all
  // (verified against cloudflared 2026.8.2). Requiring both headers meant those
  // requests fell back to the raw origin and came out as http://, so anything
  // built from this — a webhook URL handed to Stripe, an OAuth redirect — was
  // rejected for not being https.
  //
  // Falling back to the request's own host trusts nothing new: url.origin below
  // already derives from that same Host header. Only the scheme is corrected.
  const host =
    firstHeaderValue(request.headers.get("x-forwarded-host")) ?? url.host;

  try {
    return new URL(`${protocol}://${host}`).origin;
  } catch {
    return url.origin;
  }
}

export function requestWithPublicOrigin(request: Request) {
  const url = new URL(request.url);
  const publicOrigin = getPublicOrigin(request);

  if (url.origin === publicOrigin) {
    return request;
  }

  const publicUrl = new URL(
    `${url.pathname}${url.search}${url.hash}`,
    publicOrigin,
  );
  return new Request(publicUrl, request);
}
