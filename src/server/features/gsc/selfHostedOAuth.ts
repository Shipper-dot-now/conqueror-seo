import { GSC_OAUTH_PROVIDER_ID, GSC_OAUTH_SCOPES } from "@/shared/gsc";
import {
  createSelfHostedGoogleAuthorizationUrl,
  handleSelfHostedGoogleOAuthCallback,
  type SelfHostedGoogleProvider,
  type SelfHostedGoogleUser,
} from "@/server/features/google-oauth/selfHostedGoogleOAuth";

// Search Console's slice of the shared self-hosted Google OAuth flow. Every
// value here is part of an on-the-wire or on-disk format: the state namespace
// keys signatures for authorizations already in flight, and the callback path
// is registered as a redirect URI in the operator's Google Cloud console. They
// are pinned, not derived.
const GSC_SELF_HOSTED_PROVIDER: SelfHostedGoogleProvider = {
  providerId: GSC_OAUTH_PROVIDER_ID,
  scopes: GSC_OAUTH_SCOPES,
  callbackPath: "/api/gsc/oauth/callback",
  stateKeyNamespace: "conqueror:gsc:",
  label: "Search Console",
};

export async function createSelfHostedGscAuthorizationUrl(input: {
  user: SelfHostedGoogleUser;
  callbackURL: string;
  publicOrigin: string;
  /** Narrows the request to one integration; see the shared builder. */
  scopes?: readonly string[];
}) {
  return createSelfHostedGoogleAuthorizationUrl({
    provider: GSC_SELF_HOSTED_PROVIDER,
    ...input,
  });
}

export async function handleSelfHostedGscOAuthCallback(input: {
  request: Request;
  user: SelfHostedGoogleUser;
  publicOrigin: string;
}) {
  return handleSelfHostedGoogleOAuthCallback({
    provider: GSC_SELF_HOSTED_PROVIDER,
    ...input,
  });
}
