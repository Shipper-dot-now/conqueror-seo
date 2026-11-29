import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { account } from "@/db/schema";
import { GOOGLE_OAUTH_PROVIDER_ID } from "@/shared/ga4";
import { ANALYTICS_SCOPE } from "@/shared/gsc";
import {
  hasGoogleGrantWithScope,
  listGoogleGrantsWithScope,
} from "@/server/features/google-oauth/grants";
import { GscConnectionRepository } from "@/server/features/gsc/repositories/GscConnectionRepository";
import { ProjectRepository } from "@/server/features/projects/repositories/ProjectRepository";
import { AppError } from "@/server/lib/errors";
import { normalizeDomainInput } from "@/server/lib/domainUtils";
import {
  createGa4Client,
  Ga4ApiError,
  Ga4TokenError,
  type Ga4Property,
  type Ga4Report,
  type Ga4RunReportRequest,
} from "@/server/lib/ga4Client";
import {
  buildRunReportRequest,
  type Ga4ReportInput,
} from "@/server/features/ga4/runReport";
import {
  Ga4ConnectionRepository,
  type Ga4Connection,
} from "@/server/features/ga4/repositories/Ga4ConnectionRepository";

type Ga4ReportResult = {
  propertyId: string;
  propertyDisplayName: string | null;
  connectedBy: string | null;
  request: Ga4RunReportRequest;
  report: Ga4Report;
};

type Ga4PropertyListResult = {
  accounts: Array<{
    accountId: string;
    email: string | null;
    requiresReconnect: boolean;
    properties: Ga4Property[];
  }>;
};

/** Thrown when a project has no connected GA4 property. */
export class Ga4NotConnectedError extends Error {
  constructor(public readonly projectId: string) {
    super("Google Analytics is not connected for this project");
    this.name = "Ga4NotConnectedError";
  }
}

async function getConnection(projectId: string): Promise<Ga4Connection | null> {
  return Ga4ConnectionRepository.getByProjectId(projectId);
}

/** Whether this user authorized Analytics on any connected Google account
 *  (regardless of whether they've picked a property yet). Drives the
 *  connect-vs-pick UI.
 *
 *  Checked by scope rather than by the provider row: Search Console shares that
 *  row, so its presence says nothing about whether Analytics was ever approved.
 *  Reading it as a grant would show a property picker that can only 403. */
async function userHasGrant(userId: string): Promise<boolean> {
  return hasGoogleGrantWithScope(userId, ANALYTICS_SCOPE);
}

async function listGrantsForUser(userId: string) {
  return listGoogleGrantsWithScope(userId, ANALYTICS_SCOPE);
}

/** Expected ways a stored grant fails to reach GA4: no token could be minted
 *  (refresh token revoked or expired), or Google rejected the call (401/403).
 *  These surface a reconnect prompt without fault logging. */
function isExpectedGrantFailure(error: unknown): boolean {
  if (error instanceof Ga4TokenError) return true;
  return (
    error instanceof Ga4ApiError &&
    (error.status === 401 || error.status === 403)
  );
}

async function listPropertiesForUserWithGrantStatus(
  userId: string,
): Promise<Ga4PropertyListResult> {
  const grants = await listGrantsForUser(userId);
  const accounts = await Promise.all(
    grants.map(async (grant) => {
      const client = createGa4Client({
        userId,
        ga4AccountId: grant.accountId,
      });

      try {
        const properties = await client.listProperties();
        let email: string | null = null;
        try {
          email = await client.getUserInfoEmail();
        } catch {
          email = null;
        }
        return {
          accountId: grant.accountId,
          email,
          requiresReconnect: false,
          properties,
        };
      } catch (error) {
        if (!isExpectedGrantFailure(error)) {
          console.error(
            "Failed to list Google Analytics properties for account",
            grant.accountId,
            error,
          );
        }
        return {
          accountId: grant.accountId,
          email: null,
          requiresReconnect: true,
          properties: [],
        };
      }
    }),
  );
  return { accounts };
}

/** Map a property to a project. Rejects properties not present on the
 *  connector's grant. */
async function setProperty(input: {
  projectId: string;
  organizationId: string;
  propertyId: string;
  accountId: string;
  userId: string;
}): Promise<Ga4Connection> {
  const grants = await listGrantsForUser(input.userId);
  if (!grants.some((grant) => grant.accountId === input.accountId)) {
    throw new AppError(
      "NOT_FOUND",
      "That Google account isn't connected to your Conqueror account.",
    );
  }

  const client = createGa4Client({
    userId: input.userId,
    ga4AccountId: input.accountId,
  });
  const properties = await client.listProperties();
  const match = properties.find((p) => p.propertyId === input.propertyId);
  if (!match) {
    throw new AppError(
      "NOT_FOUND",
      "That Analytics property isn't available on your connected Google account.",
    );
  }

  let connectedAccountEmail: string | null = null;
  try {
    connectedAccountEmail = await client.getUserInfoEmail();
  } catch {
    connectedAccountEmail = null;
  }

  const connection = await Ga4ConnectionRepository.upsert({
    projectId: input.projectId,
    organizationId: input.organizationId,
    propertyId: input.propertyId,
    propertyDisplayName: match.displayName,
    connectedByUserId: input.userId,
    ga4AccountId: input.accountId,
    connectedAccountEmail,
  });

  await fillProjectDomainFromProperty({
    projectId: input.projectId,
    organizationId: input.organizationId,
    client,
    propertyId: input.propertyId,
  });

  return connection;
}

/**
 * Give the project a domain when it has none, taken from the property's first
 * web data stream, or failing that from where its traffic actually lands.
 *
 * Search Console does the same from its bound site, and whichever binds first
 * wins — a domain already on the project is never touched, whether it came
 * from the other integration or from the user typing it. Analytics matters
 * here because it can now be connected on its own: onboarding offers it as a
 * standalone button, so without this an Analytics-only user reaches the app
 * with no domain, and everything keyed off it (backlinks, the WordPress site
 * URL prefill) stays empty.
 *
 * Best-effort: the extra API calls, an odd stream URL and a property with no
 * traffic must none of them fail the property bind itself, which is what the
 * user actually asked for.
 */
async function fillProjectDomainFromProperty(input: {
  projectId: string;
  organizationId: string;
  client: ReturnType<typeof createGa4Client>;
  propertyId: string;
}): Promise<void> {
  try {
    const project = await ProjectRepository.getProjectForOrganization(
      input.projectId,
      input.organizationId,
    );
    if (!project || project.domain) return;

    // Configuration first, traffic second. A stream's defaultUri is what the
    // owner declared the site to be; the busiest hostname is inferred, and only
    // worth asking for when nothing was declared -- Firebase creates web
    // streams with no URL at all, which is common enough to be worth the
    // second call.
    const [streamUrl] = await input.client.listWebStreamUrls(input.propertyId);
    const source =
      streamUrl ?? (await input.client.busiestHostname(input.propertyId));
    if (!source) return;

    await ProjectRepository.updateProjectDomain(
      input.projectId,
      input.organizationId,
      normalizeDomainInput(source, false),
    );
  } catch (error) {
    console.warn("ga4.set-property: could not derive project domain:", error);
  }
}

async function unlinkUserGrant(
  userId: string,
  ga4AccountId: string,
): Promise<void> {
  await db
    .delete(account)
    .where(
      and(
        eq(account.userId, userId),
        eq(account.providerId, GOOGLE_OAUTH_PROVIDER_ID),
        eq(account.accountId, ga4AccountId),
      ),
    );
}

async function disconnect(input: {
  projectId: string;
  userId: string;
}): Promise<void> {
  const connection = await Ga4ConnectionRepository.getByProjectId(
    input.projectId,
  );
  await Ga4ConnectionRepository.deleteByProjectId(input.projectId);
  if (
    connection?.ga4AccountId &&
    connection.connectedByUserId === input.userId
  ) {
    // One Google grant serves Search Console and Analytics, so it may only be
    // dropped once NEITHER integration is using it. Checking just this table
    // would revoke a grant Search Console still depends on, silently breaking
    // an integration the user never touched.
    const [usedByGa4, usedByGsc] = await Promise.all([
      Ga4ConnectionRepository.existsForConnectorAccount(
        input.userId,
        connection.ga4AccountId,
      ),
      GscConnectionRepository.existsForConnectorAccount(
        input.userId,
        connection.ga4AccountId,
      ),
    ]);
    if (!usedByGa4 && !usedByGsc) {
      await unlinkUserGrant(input.userId, connection.ga4AccountId);
    }
  }
}

/** Pass-through of GA4 `runReport` for a project's connected property. */
async function getReport(input: Ga4ReportInput): Promise<Ga4ReportResult> {
  const connection = await Ga4ConnectionRepository.getByProjectId(
    input.projectId,
  );
  if (!connection) {
    throw new Ga4NotConnectedError(input.projectId);
  }
  const request = buildRunReportRequest(input);
  const client = createGa4Client({
    userId: connection.connectedByUserId,
    ga4AccountId: connection.ga4AccountId ?? undefined,
  });
  const report = await client.runReport(connection.propertyId, request);
  return {
    propertyId: connection.propertyId,
    propertyDisplayName: connection.propertyDisplayName,
    connectedBy: connection.connectedAccountEmail,
    request,
    report,
  };
}

export const Ga4Service = {
  getConnection,
  userHasGrant,
  listPropertiesForUserWithGrantStatus,
  setProperty,
  disconnect,
  getReport,
};
