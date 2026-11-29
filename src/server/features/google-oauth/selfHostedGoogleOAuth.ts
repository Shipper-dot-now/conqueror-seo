import { symmetricEncrypt } from "better-auth/crypto";
import { and, eq } from "drizzle-orm";
import { decodeJwt } from "jose";
import { z } from "zod";
import { db } from "@/db";
import { account } from "@/db/schema";
import { getAuth } from "@/lib/auth";
import { base64UrlToBytes, bytesToBase64Url } from "@/server/lib/base64url";
import { AppError } from "@/server/lib/errors";
import {
  getGscOAuthClientConfig,
  hasSelfHostedGscConfig,
} from "@/server/features/gsc/oauth-config";

// Self-hosted deployments cannot use Better Auth's genericOAuth link flow (it
// needs a browser session against the hosted app), so each Google integration
// runs its own authorization-code exchange and writes the grant into the same
// `account` table Better Auth reads from.
//
// The flow is identical for every Google integration; only the provider id,
// scopes, callback path and user-facing label differ. Those are the descriptor
// below, so Search Console and Analytics share one implementation and cannot
// drift apart in how they store or encrypt a grant.

const GOOGLE_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";

export type SelfHostedGoogleUser = {
  userId: string;
  userEmail: string;
};

export type SelfHostedGoogleProvider = {
  /** Better Auth providerId the grant is stored under. */
  providerId: string;
  scopes: readonly string[];
  /** Same-origin path this provider's OAuth callback route is mounted at. */
  callbackPath: string;
  /** Namespaces the HMAC state key so one provider's state cannot be replayed
   *  at another's callback. Part of the on-the-wire format: changing it
   *  invalidates in-flight authorizations. */
  stateKeyNamespace: string;
  /** Appears in user-facing errors, e.g. "Search Console". */
  label: string;
};

const oauthStateSchema = z.object({
  userId: z.string().min(1),
  callbackPath: z.string().min(1),
  exp: z.number().int(),
});

const googleTokenResponseSchema = z.object({
  access_token: z.string().min(1),
  expires_in: z.number().optional(),
  refresh_token: z.string().optional(),
  scope: z.string().optional(),
  id_token: z.string().optional(),
  token_type: z.string().optional(),
});

const googleIdTokenSchema = z.object({
  sub: z.string().min(1),
});

type GoogleTokenResponse = z.infer<typeof googleTokenResponseSchema>;

async function getStateKey(namespace: string, clientSecret: string) {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(`${namespace}${clientSecret}`),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

async function signState(
  payload: string,
  namespace: string,
  clientSecret: string,
) {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await getStateKey(namespace, clientSecret),
    new TextEncoder().encode(payload),
  );
  return bytesToBase64Url(new Uint8Array(signature));
}

function getSafeCallbackPath(callbackURL: string, publicOrigin: string) {
  try {
    const url = new URL(callbackURL, publicOrigin);
    if (url.origin !== publicOrigin) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}

async function createState(input: {
  provider: SelfHostedGoogleProvider;
  clientSecret: string;
  userId: string;
  callbackURL: string;
  publicOrigin: string;
}) {
  const payload = bytesToBase64Url(
    new TextEncoder().encode(
      JSON.stringify({
        userId: input.userId,
        callbackPath: getSafeCallbackPath(
          input.callbackURL,
          input.publicOrigin,
        ),
        exp: Date.now() + 10 * 60 * 1_000,
      }),
    ),
  );
  const signature = await signState(
    payload,
    input.provider.stateKeyNamespace,
    input.clientSecret,
  );
  return `${payload}.${signature}`;
}

async function verifyState(
  state: string,
  provider: SelfHostedGoogleProvider,
  clientSecret: string,
) {
  const [payload, signature] = state.split(".");
  if (!payload || !signature) {
    throw new AppError("VALIDATION_ERROR", `Invalid ${provider.label} state`);
  }

  const ok = await crypto.subtle.verify(
    "HMAC",
    await getStateKey(provider.stateKeyNamespace, clientSecret),
    base64UrlToBytes(signature),
    new TextEncoder().encode(payload),
  );
  if (!ok) {
    throw new AppError("VALIDATION_ERROR", `Invalid ${provider.label} state`);
  }

  const parsed = oauthStateSchema.parse(
    JSON.parse(new TextDecoder().decode(base64UrlToBytes(payload))),
  );
  if (parsed.exp < Date.now()) {
    throw new AppError("VALIDATION_ERROR", `Expired ${provider.label} state`);
  }

  return parsed;
}

function getRedirectUri(
  provider: SelfHostedGoogleProvider,
  publicOrigin: string,
) {
  return `${publicOrigin}${provider.callbackPath}`;
}

function accessTokenExpiresAt(tokens: GoogleTokenResponse) {
  return new Date(Date.now() + (tokens.expires_in ?? 3600) * 1_000);
}

/**
 * What Google says it granted, never what we asked for.
 *
 * A connect button requests one integration's scope, so the provider's full
 * list is not a safe stand-in: recording it would claim Analytics on a grant
 * that only carries Search Console, and the Analytics card would then show a
 * property picker that can only ever 403. Google always reports `scope` on an
 * authorization-code exchange; if it somehow does not, an empty scope reads as
 * "nothing granted" and the user is asked to connect again — a wasted click,
 * versus a connection that appears to work and cannot.
 */
function storedScope(tokens: GoogleTokenResponse) {
  return tokens.scope ? tokens.scope.trim().split(/\s+/).join(",") : "";
}

function getGoogleAccountId(
  provider: SelfHostedGoogleProvider,
  tokens: GoogleTokenResponse,
) {
  if (!tokens.id_token) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Google did not return an ID token for ${provider.label}.`,
    );
  }

  return googleIdTokenSchema.parse(decodeJwt(tokens.id_token)).sub;
}

async function upsertGrant(input: {
  provider: SelfHostedGoogleProvider;
  user: SelfHostedGoogleUser;
  tokens: GoogleTokenResponse;
}) {
  // Encrypt tokens at rest exactly the way Better Auth's setTokenUtil does
  // (same key from BETTER_AUTH_SECRET, same crypto, same encryptOAuthTokens
  // gate), so getAccessToken decrypts them on read — and so flipping the flag
  // can never desync the write and read paths.
  const ctx = await getAuth().$context;
  const encrypt = (value: string) =>
    ctx.options.account?.encryptOAuthTokens
      ? symmetricEncrypt({ key: ctx.secretConfig, data: value })
      : value;
  const googleAccountId = getGoogleAccountId(input.provider, input.tokens);

  const existing = await db
    .select({ id: account.id, refreshToken: account.refreshToken })
    .from(account)
    .where(
      and(
        eq(account.userId, input.user.userId),
        eq(account.providerId, input.provider.providerId),
        eq(account.accountId, googleAccountId),
      ),
    )
    .limit(1);

  const accountValues = {
    accountId: googleAccountId,
    providerId: input.provider.providerId,
    userId: input.user.userId,
    accessToken: await encrypt(input.tokens.access_token),
    // A fresh refresh token is encrypted here; an absent one falls back to the
    // already-encrypted value stored on the existing grant.
    refreshToken: input.tokens.refresh_token
      ? await encrypt(input.tokens.refresh_token)
      : (existing[0]?.refreshToken ?? null),
    idToken: input.tokens.id_token
      ? await encrypt(input.tokens.id_token)
      : null,
    accessTokenExpiresAt: accessTokenExpiresAt(input.tokens),
    refreshTokenExpiresAt: null,
    scope: storedScope(input.tokens),
    password: null,
  };

  if (existing[0]) {
    await db
      .update(account)
      .set({ ...accountValues, updatedAt: new Date() })
      .where(eq(account.id, existing[0].id));
    return;
  }

  await db.insert(account).values({
    id: crypto.randomUUID(),
    ...accountValues,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

async function exchangeCode(input: {
  provider: SelfHostedGoogleProvider;
  code: string;
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}) {
  const response = await fetch(GOOGLE_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: input.code,
      client_id: input.clientId,
      client_secret: input.clientSecret,
      redirect_uri: input.redirectUri,
      grant_type: "authorization_code",
    }),
  });

  if (!response.ok) {
    throw new AppError(
      "VALIDATION_ERROR",
      `Google rejected the ${input.provider.label} authorization code.`,
    );
  }

  return googleTokenResponseSchema.parse(await response.json());
}

export async function createSelfHostedGoogleAuthorizationUrl(input: {
  provider: SelfHostedGoogleProvider;
  user: SelfHostedGoogleUser;
  callbackURL: string;
  publicOrigin: string;
  /**
   * Ask for less than the provider's full list — a connect button for one
   * integration should not request the other's scope. Intersected with the
   * provider's own scopes below, so this can only ever narrow the request:
   * the caller is the browser, and it must not be able to widen what the app
   * asks Google for.
   */
  scopes?: readonly string[];
}) {
  const config = await getGscOAuthClientConfig();
  if (!config || !(await hasSelfHostedGscConfig())) {
    throw new AppError(
      "AUTH_CONFIG_MISSING",
      `${input.provider.label} is not configured. Set GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and BETTER_AUTH_SECRET.`,
    );
  }

  const redirectUri = getRedirectUri(input.provider, input.publicOrigin);
  const state = await createState({
    provider: input.provider,
    clientSecret: config.clientSecret,
    userId: input.user.userId,
    callbackURL: input.callbackURL,
    publicOrigin: input.publicOrigin,
  });
  const url = new URL(GOOGLE_AUTH_URL);
  url.searchParams.set("client_id", config.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  const requested = input.scopes
    ? input.provider.scopes.filter((scope) => input.scopes?.includes(scope))
    : input.provider.scopes;
  url.searchParams.set(
    "scope",
    (requested.length > 0 ? requested : input.provider.scopes).join(" "),
  );
  url.searchParams.set("access_type", "offline");
  // Incremental authorization: narrowing the request above must not narrow the
  // grant. Google otherwise returns a token carrying only the scopes just
  // approved, which upsertGrant writes over the row both integrations share —
  // connecting Analytics would silently disconnect Search Console. With this,
  // Google returns the union of old and new scopes.
  url.searchParams.set("include_granted_scopes", "true");
  url.searchParams.set("prompt", "select_account consent");
  url.searchParams.set("state", state);

  return url.toString();
}

export async function handleSelfHostedGoogleOAuthCallback(input: {
  provider: SelfHostedGoogleProvider;
  request: Request;
  user: SelfHostedGoogleUser;
  publicOrigin: string;
}) {
  const config = await getGscOAuthClientConfig();
  if (!config) {
    return new Response(
      `Missing Google ${input.provider.label} OAuth configuration`,
      { status: 500 },
    );
  }

  const url = new URL(input.request.url);
  const stateParam = url.searchParams.get("state");
  if (!stateParam) {
    return new Response(`Missing ${input.provider.label} OAuth state`, {
      status: 400,
    });
  }

  const state = await verifyState(
    stateParam,
    input.provider,
    config.clientSecret,
  );
  if (state.userId !== input.user.userId) {
    return new Response(`${input.provider.label} OAuth user mismatch`, {
      status: 403,
    });
  }

  // state.callbackPath is a validated same-origin relative path
  // (getSafeCallbackPath). Redirect with a *relative* Location so the browser
  // resolves it against the real request origin — this avoids trusting
  // x-forwarded-host for the final hop.
  const redirectToCallback = () =>
    new Response(null, {
      status: 303,
      headers: { Location: state.callbackPath },
    });

  if (url.searchParams.get("error")) {
    return redirectToCallback();
  }

  const code = url.searchParams.get("code");
  if (!code) {
    return new Response(`Missing ${input.provider.label} OAuth code`, {
      status: 400,
    });
  }

  const tokens = await exchangeCode({
    provider: input.provider,
    code,
    clientId: config.clientId,
    clientSecret: config.clientSecret,
    redirectUri: getRedirectUri(input.provider, input.publicOrigin),
  });
  await upsertGrant({ provider: input.provider, user: input.user, tokens });

  return redirectToCallback();
}
