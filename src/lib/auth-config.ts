import { env } from "cloudflare:workers";
import { genericOAuth, organization } from "better-auth/plugins";
import { baseAuthOptions } from "@/lib/auth-options";
import { GSC_OAUTH_PROVIDER_ID, GSC_OAUTH_SCOPES } from "@/shared/gsc";
import { organizationAc, organizationRoles } from "@/shared/organization-roles";
import { buildAcceptInvitationPath } from "@/shared/workspaces";

/** How long a workspace invitation stays acceptable. */
const INVITATION_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60;

type InvitationEmailSender = (input: {
  email: string;
  invitedByName: string;
  organizationName: string;
  inviteUrl: string;
}) => Promise<void>;

/**
 * Read straight off env rather than through auth.ts's validated
 * `getHostedBaseUrl()`, which would import this module's importer. Only the
 * hosted path passes a sender, and hosted is exactly where BETTER_AUTH_URL is
 * required — so an empty value here means a misconfigured deployment, and a
 * link to nowhere is more debuggable than a silently dropped invitation.
 */
function buildInvitationUrl(invitationId: string) {
  const baseUrl = env.BETTER_AUTH_URL?.trim().replace(/\/+$/, "") ?? "";
  return `${baseUrl}${buildAcceptInvitationPath(invitationId)}`;
}

export function createBaseAuthConfig(options?: {
  /**
   * Injected rather than imported so this module stays free of the Encharge
   * client — cli-auth.ts builds this same config purely to generate the Drizzle
   * schema, and must not drag the mail sender (and its env reads) along.
   * Self-hosted passes nothing, which leaves invitations un-sent; the team UI
   * is hosted-only for the same reason.
   */
  sendInvitationEmail?: InvitationEmailSender;
}) {
  return {
    ...baseAuthOptions,
    advanced: {
      ipAddress: {
        // On Cloudflare Workers the client IP arrives in CF-Connecting-IP;
        // x-forwarded-for (better-auth's default) is absent, so without this
        // getIp() returns null and rate limiting is silently skipped on every
        // /api/auth endpoint. Header lookup is case-insensitive.
        ipAddressHeaders: ["cf-connecting-ip"],
      },
    },
    account: {
      // Encrypt OAuth access/refresh tokens at rest in D1. Also covers the
      // google social-login tokens; the key derives from BETTER_AUTH_SECRET.
      encryptOAuthTokens: true,
      accountLinking: {
        // Allow connecting a Google account whose email differs from the
        // logged-in user's (agency/freelancer managing a client's property).
        allowDifferentEmails: true,
      },
    },
    plugins: [
      // Block user-initiated org creation. Each workspace is its own billing
      // account, and a workspace that appears without passing through
      // WorkspaceService defaults to trial-eligible — so an authenticated user
      // hitting POST /api/auth/organization/create directly would hand
      // themselves another 7-day trial, and with it the included usage that
      // lands on the trial's $0 invoice, once per workspace.
      //
      // Every workspace we make is created server-side via
      // `auth.api.createOrganization({ body: { userId } })` — a "system action"
      // (no session, userId in the body) which better-auth exempts from this
      // flag. That covers the one made at signup and the ones made from the
      // switcher; the latter go through WorkspaceService, which marks them
      // trial-ineligible in the same call, so they are charged immediately.
      organization({
        allowUserToCreateOrganization: false,
        ac: organizationAc,
        roles: organizationRoles,
        invitationExpiresIn: INVITATION_EXPIRES_IN_SECONDS,
        ...(options?.sendInvitationEmail
          ? {
              sendInvitationEmail: async (data) => {
                await options.sendInvitationEmail?.({
                  email: data.email,
                  invitedByName:
                    data.inviter.user.name?.trim() || data.inviter.user.email,
                  organizationName: data.organization.name,
                  inviteUrl: buildInvitationUrl(data.id),
                });
              },
            }
          : {}),
      }),
      genericOAuth({
        config: [
          {
            // One provider for both Google integrations: the scopes list covers
            // Search Console and Analytics, so a single approval connects both.
            // The id keeps its Search Console name because existing grants are
            // stored against it (see GSC_OAUTH_PROVIDER_ID).
            providerId: GSC_OAUTH_PROVIDER_ID,
            clientId: env.GOOGLE_CLIENT_ID?.trim() ?? "",
            clientSecret: env.GOOGLE_CLIENT_SECRET?.trim() ?? "",
            // Google's endpoints spelled out rather than discovered. The
            // discovery document is fetched from accounts.google.com on every
            // connect click and on every token refresh, which buys nothing —
            // these three URLs are stable, and better-auth's own built-in
            // Google provider hardcodes them the same way. Only the
            // authorization URL is on accounts.google.com, and the browser is
            // what visits it; the server now talks solely to the two
            // googleapis.com hosts.
            authorizationUrl: "https://accounts.google.com/o/oauth2/v2/auth",
            tokenUrl: "https://oauth2.googleapis.com/token",
            userInfoUrl: "https://openidconnect.googleapis.com/v1/userinfo",
            scopes: [...GSC_OAUTH_SCOPES],
            // Incremental authorization. Search Console and Analytics share
            // one grant row, and a connect button asks for only its own scope
            // — so without this, approving Analytics returns a grant carrying
            // analytics.readonly ALONE and overwrites the row, silently
            // disconnecting Search Console (and vice versa). With it, Google
            // adds the new scope to what the account already granted and
            // returns the union, so connecting one never revokes the other.
            authorizationUrlParams: { include_granted_scopes: "true" },
            accessType: "offline", // request a refresh token
            prompt: "select_account consent",
            pkce: true,
          },
        ],
      }),
    ],
  };
}
