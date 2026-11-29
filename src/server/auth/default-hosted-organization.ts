import { AuthRepository } from "@/server/auth/repositories/AuthRepository";
import { APP_NAME } from "@/shared/brand";
import { slugify, toHex } from "./org-slug";

type HostedUser = {
  id: string;
  email: string;
  name?: string | null;
  lastActiveOrganizationId?: string | null;
};

type HostedOrganizationCreateInput = {
  name: string;
  slug: string;
  userId: string;
};

type HostedOrganizationCreator = (
  input: HostedOrganizationCreateInput,
) => Promise<{ id: string }>;

function getDefaultHostedOrganizationName(user: HostedUser) {
  const name = user.name?.trim() || user.email.split("@")[0] || APP_NAME;
  return `${name}'s workspace`;
}

function getDefaultHostedOrganizationSlug(user: HostedUser) {
  const slugSource =
    user.name?.trim() || user.email.split("@")[0] || "workspace";
  const suffix = toHex(user.id).slice(0, 12);
  return `${slugify(slugSource)}-${suffix}`;
}

async function getHostedUser(userId: string) {
  const hostedUser = await AuthRepository.getHostedUser(userId);

  if (!hostedUser?.email) {
    throw new Error("Failed to resolve hosted user for session setup");
  }

  return hostedUser;
}

async function createDefaultHostedOrganization(
  user: HostedUser,
  createOrganization: HostedOrganizationCreator,
) {
  try {
    const createdOrganization = await createOrganization({
      name: getDefaultHostedOrganizationName(user),
      slug: getDefaultHostedOrganizationSlug(user),
      userId: user.id,
    });

    return createdOrganization.id;
  } catch (error) {
    const organizationId = await AuthRepository.findFirstOrganizationIdForUser(
      user.id,
    );

    if (organizationId) {
      return organizationId;
    }

    throw error;
  }
}

/**
 * Which of the user's workspaces they should land in, or null if they have
 * none.
 *
 * Prefers the one they were last in — otherwise a user with several workspaces
 * is dropped back into whichever one they joined first on every sign-in, and
 * switching never survives a session. Membership is re-checked before that
 * preference is honoured, so a stale pointer (they were removed from the
 * workspace, or it was deleted) falls back instead of granting access.
 */
async function findPreferredOrganizationId(user: HostedUser) {
  if (user.lastActiveOrganizationId) {
    const role = await AuthRepository.getMembershipRole(
      user.id,
      user.lastActiveOrganizationId,
    );

    if (role) {
      return user.lastActiveOrganizationId;
    }
  }

  return AuthRepository.findFirstOrganizationIdForUser(user.id);
}

export async function getOrCreateDefaultHostedOrganization(
  userId: string,
  createOrganization: HostedOrganizationCreator,
) {
  const hostedUser = await getHostedUser(userId);
  const existingOrganizationId = await findPreferredOrganizationId(hostedUser);

  if (existingOrganizationId) {
    return existingOrganizationId;
  }

  return createDefaultHostedOrganization(hostedUser, createOrganization);
}

/**
 * The session hook's variant: same resolution, but it declines to create a
 * personal workspace for someone who is only here because they were invited.
 *
 * Without this, accepting an invitation costs the invitee a second workspace
 * they never asked for — created moments earlier by their own sign-up, unpaid,
 * and waiting behind the card wall in their switcher forever.
 *
 * Returning null leaves the session with no active workspace, which is the
 * honest state for someone who has not accepted yet. If they wander into the
 * app instead of accepting, resolveHostedContext still creates one — this is
 * the optimistic path, not the guarantee.
 */
export async function resolveSessionActiveOrganization(
  userId: string,
  createOrganization: HostedOrganizationCreator,
  now: Date,
): Promise<string | null> {
  const hostedUser = await getHostedUser(userId);
  const existingOrganizationId = await findPreferredOrganizationId(hostedUser);

  if (existingOrganizationId) {
    return existingOrganizationId;
  }

  if (await AuthRepository.hasPendingInvitation(hostedUser.email, now)) {
    return null;
  }

  return createDefaultHostedOrganization(hostedUser, createOrganization);
}
