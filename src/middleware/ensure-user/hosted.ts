import { getAuth, hasHostedAuthConfig } from "@/lib/auth";
import { getActiveOrganizationId } from "@/lib/auth-session";
import { getOrCreateDefaultHostedOrganization } from "@/server/auth/default-hosted-organization";
import { AuthRepository } from "@/server/auth/repositories/AuthRepository";
import { AppError } from "@/server/lib/errors";
import type { EnsuredUserContext } from "./types";

async function requireHostedSession(headers: Headers) {
  if (!hasHostedAuthConfig()) {
    throw new AppError(
      "AUTH_CONFIG_MISSING",
      "Missing Better Auth hosted configuration",
    );
  }

  const session = await getAuth().api.getSession({ headers });

  if (!session?.user?.id || !session.user.email) {
    throw new AppError("UNAUTHENTICATED");
  }

  return session;
}

export async function resolveHostedContext(
  headers: Headers,
): Promise<EnsuredUserContext> {
  const session = await requireHostedSession(headers);
  const activeOrganizationId = getActiveOrganizationId(session);

  if (activeOrganizationId) {
    const role = await AuthRepository.getMembershipRole(
      session.user.id,
      activeOrganizationId,
    );

    if (role) {
      return {
        userId: session.user.id,
        userEmail: session.user.email,
        emailVerified: session.user.emailVerified ?? false,
        organizationId: activeOrganizationId,
        role,
      };
    }

    // The session names a workspace the user is no longer a member of — they
    // were removed, or it was deleted. The session outlives the membership (it
    // is stored on the session row and cached in a cookie for 5 minutes), so
    // this is the point where that stops mattering: fall through and re-resolve
    // rather than serve a workspace they have been put out of.
  }

  const authApi = getAuth().api;
  const organizationId = await getOrCreateDefaultHostedOrganization(
    session.user.id,
    (body) => authApi.createOrganization({ body }),
  );

  await authApi.setActiveOrganization({
    headers,
    body: { organizationId },
  });

  return {
    userId: session.user.id,
    userEmail: session.user.email,
    emailVerified: session.user.emailVerified ?? false,
    organizationId,
    // Either an existing membership or a workspace just created for this user,
    // who is its owner by `creatorRole`. A missing row here would mean the
    // create silently produced no membership, so "owner" is the honest default.
    role:
      (await AuthRepository.getMembershipRole(
        session.user.id,
        organizationId,
      )) ?? "owner",
  };
}
