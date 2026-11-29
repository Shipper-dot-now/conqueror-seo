import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Ga4Service } from "@/server/features/ga4/services/Ga4Service";
import { findPropertyForDomain } from "@/server/features/ga4/suggestProperty";
import { getGa4DashboardReport } from "@/server/features/ga4/dashboardReport";
// Both Google integrations share one OAuth client, so readiness is the same check.
import { hasSelfHostedGscConfig } from "@/server/features/gsc/oauth-config";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";
import { requireProjectContext } from "@/serverFunctions/middleware";

const projectScopedSchema = z.object({ projectId: z.string().min(1) });
const setPropertySchema = projectScopedSchema.extend({
  accountId: z.string().min(1),
  propertyId: z.string().min(1),
});

export const getGa4Connection = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectScopedSchema)
  .handler(async ({ context }) => {
    const [connection, currentUserHasGrant, hosted, googleConfigured] =
      await Promise.all([
        Ga4Service.getConnection(context.projectId),
        Ga4Service.userHasGrant(context.userId),
        isHostedServerAuthMode(),
        hasSelfHostedGscConfig(),
      ]);
    return {
      connected: Boolean(connection),
      currentUserHasGrant,
      googleOAuthConfigured: hosted || googleConfigured,
      propertyId: connection?.propertyId ?? null,
      propertyDisplayName: connection?.propertyDisplayName ?? null,
      connectedByEmail: connection?.connectedAccountEmail ?? null,
      connectedAt: connection?.createdAt ?? null,
    };
  });

export const listGa4Properties = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectScopedSchema)
  .handler(async ({ context }) => {
    const [propertyList, connection] = await Promise.all([
      Ga4Service.listPropertiesForUserWithGrantStatus(context.userId),
      Ga4Service.getConnection(context.projectId),
    ]);
    // Nothing bound yet: fall back to the property that IS the project's
    // domain, so the user is not asked to name their site a second time. Only
    // a pre-selection — saving stays their click, and no match leaves the
    // picker empty.
    const suggestion = connection
      ? null
      : await findPropertyForDomain({
          userId: context.userId,
          projectDomain: context.project.domain,
          candidates: propertyList.accounts.flatMap((grant) =>
            grant.requiresReconnect
              ? []
              : grant.properties.map((property) => ({
                  accountId: grant.accountId,
                  propertyId: property.propertyId,
                })),
          ),
        });

    return {
      accounts: propertyList.accounts.map((grant) => ({
        accountId: grant.accountId,
        email: grant.email,
        requiresReconnect: grant.requiresReconnect,
        properties: grant.properties.map((property) => ({
          propertyId: property.propertyId,
          displayName: property.displayName,
          accountName: property.accountName,
          isSelected:
            (connection?.ga4AccountId === grant.accountId &&
              connection?.propertyId === property.propertyId) ||
            (suggestion?.accountId === grant.accountId &&
              suggestion.propertyId === property.propertyId),
        })),
      })),
    };
  });

export const setGa4Property = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(setPropertySchema)
  .handler(async ({ data, context }) => {
    const connection = await Ga4Service.setProperty({
      projectId: context.projectId,
      organizationId: context.organizationId,
      accountId: data.accountId,
      propertyId: data.propertyId,
      userId: context.userId,
    });
    return { connected: true as const, propertyId: connection.propertyId };
  });

export const disconnectGa4 = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectScopedSchema)
  .handler(async ({ context }) => {
    await Ga4Service.disconnect({
      projectId: context.projectId,
      userId: context.userId,
    });
    return { connected: false as const };
  });

/**
 * Headline Analytics numbers for the dashboard card. Free first-party data, so
 * unmetered — the same footing as the Search Console report beside it.
 */
export const getGa4DashboardSummary = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectScopedSchema)
  .handler(({ context }) => getGa4DashboardReport(context.projectId));
