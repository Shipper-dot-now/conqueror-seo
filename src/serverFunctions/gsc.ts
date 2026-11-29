import { isSameSite } from "@/shared/site-match";
import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { GscService } from "@/server/features/gsc/services/GscService";
import { hasSelfHostedGscConfig } from "@/server/features/gsc/oauth-config";
import { createSelfHostedGscAuthorizationUrl } from "@/server/features/gsc/selfHostedOAuth";
import { getPublicOrigin } from "@/server/mcp/public-origin";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";
import {
  requireProjectContext,
  requireProjectWriteAccess,
  requireWriteAccess,
} from "@/serverFunctions/middleware";

const projectScopedSchema = z.object({ projectId: z.string().min(1) });
const setSiteSchema = projectScopedSchema.extend({
  accountId: z.string().min(1),
  siteUrl: z.string().min(1),
});
const startSelfHostedLinkSchema = z.object({
  callbackURL: z.string().min(1),
  // Which Google integrations this button asks for. Validated against the
  // provider's own list server-side, so a caller cannot widen the request by
  // sending scopes the app never intends to hold.
  scopes: z.array(z.string().min(1)).min(1).optional(),
});

// Account-level grant check (no project needed) for surfaces like onboarding
// where the user hasn't picked a project yet. The OAuth grant is per-account;
// binding a property to a project happens later in Integrations.
export const getGscConnection = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectScopedSchema)
  .handler(async ({ context }) => {
    const [connection, currentUserHasGrant, hosted, gscConfigured] =
      await Promise.all([
        GscService.getConnection(context.projectId),
        GscService.userHasGrant(context.userId),
        isHostedServerAuthMode(),
        hasSelfHostedGscConfig(),
      ]);
    return {
      connected: Boolean(connection),
      currentUserHasGrant,
      googleOAuthConfigured: hosted || gscConfigured,
      siteUrl: connection?.siteUrl ?? null,
      connectedByEmail: connection?.connectedAccountEmail ?? null,
      connectedAt: connection?.createdAt ?? null,
    };
  });

export const listGscSites = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectScopedSchema)
  .handler(async ({ context }) => {
    const [siteList, connection] = await Promise.all([
      GscService.listSitesForUserWithGrantStatus(context.userId),
      GscService.getConnection(context.projectId),
    ]);
    // Nothing bound yet: fall back to the property that IS the project's
    // domain. The user told us the site once (typed here, or derived from
    // whichever integration they connected first), so asking them to pick it
    // again out of a list is the app forgetting what it was told.
    //
    // Only ever a pre-selection. Saving is still their click, and no match
    // leaves the picker empty rather than guessing.
    const projectDomain = context.project.domain;
    const suggestByDomain = !connection;
    let domainSuggested = false;

    let legacySelectionMatched = false;
    return {
      accounts: siteList.accounts.map((grant) => ({
        accountId: grant.accountId,
        email: grant.email,
        requiresReconnect: grant.requiresReconnect,
        sites: grant.sites.map((site) => {
          const isSelected = connection?.gscAccountId
            ? connection.gscAccountId === grant.accountId &&
              connection.siteUrl === site.siteUrl
            : !legacySelectionMatched && connection?.siteUrl === site.siteUrl;
          if (!connection?.gscAccountId && isSelected) {
            legacySelectionMatched = true;
          }
          const selectable = site.permissionLevel !== "siteUnverifiedUser";
          // First match only: the same domain can appear as both a domain
          // property and a URL-prefix one, and two selected rows would leave
          // the picker showing neither.
          const suggested =
            suggestByDomain &&
            !domainSuggested &&
            selectable &&
            isSameSite(site.siteUrl, projectDomain);
          if (suggested) domainSuggested = true;
          return {
            siteUrl: site.siteUrl,
            permissionLevel: site.permissionLevel,
            selectable,
            isSelected: isSelected || suggested,
          };
        }),
      })),
    };
  });

export const setGscSite = createServerFn({ method: "POST" })
  .middleware(requireProjectWriteAccess)
  .validator(setSiteSchema)
  .handler(async ({ data, context }) => {
    const connection = await GscService.setSite({
      projectId: context.projectId,
      organizationId: context.organizationId,
      accountId: data.accountId,
      siteUrl: data.siteUrl,
      userId: context.userId,
    });
    return { connected: true as const, siteUrl: connection.siteUrl };
  });

export const disconnectGsc = createServerFn({ method: "POST" })
  .middleware(requireProjectWriteAccess)
  .validator(projectScopedSchema)
  .handler(async ({ context }) => {
    await GscService.disconnect({
      projectId: context.projectId,
      userId: context.userId,
    });
    return { connected: false as const };
  });

export const startSelfHostedGscLink = createServerFn({ method: "POST" })
  .middleware(requireWriteAccess)
  .validator(startSelfHostedLinkSchema)
  .handler(async ({ data, context }) => {
    const publicOrigin = getPublicOrigin(getRequest());
    const url = await createSelfHostedGscAuthorizationUrl({
      user: {
        userId: context.userId,
        userEmail: context.userEmail,
      },
      callbackURL: data.callbackURL,
      publicOrigin,
      scopes: data.scopes,
    });

    return { url };
  });
