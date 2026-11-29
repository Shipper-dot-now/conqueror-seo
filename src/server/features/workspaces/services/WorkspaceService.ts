import { getAuth } from "@/lib/auth";
import { AuthRepository } from "@/server/auth/repositories/AuthRepository";
import { slugify, toHex } from "@/server/auth/org-slug";
import { WorkspaceRepository } from "@/server/features/workspaces/repositories/WorkspaceRepository";
import { AppError } from "@/server/lib/errors";
import {
  FALLBACK_WORKSPACE_NAME,
  WORKSPACE_NAME_MAX_LENGTH,
} from "@/shared/workspaces";

function buildWorkspaceSlug(name: string) {
  // The slug column is unique across every workspace in the deployment, and two
  // agencies naming a workspace "Acme" is ordinary, so the name alone can't be
  // it. The random suffix makes a collision a non-event rather than a failed
  // creation the user has to work around by renaming.
  const suffix = toHex(crypto.randomUUID()).slice(0, 12);
  return `${slugify(name)}-${suffix}`;
}

async function listWorkspaces(userId: string, activeOrganizationId: string) {
  const workspaces = await WorkspaceRepository.listWorkspacesForUser(userId);

  return workspaces.map((workspace) => ({
    ...workspace,
    isActive: workspace.id === activeOrganizationId,
  }));
}

/**
 * Create an extra workspace and move the user into it.
 *
 * Goes through Better Auth's `createOrganization` as a system action (userId in
 * the body, no session) because `allowUserToCreateOrganization` is false —
 * see auth-config.ts for why direct creation stays shut.
 */
async function createWorkspace(args: {
  userId: string;
  name: string;
  headers: Headers;
}) {
  const name = args.name.trim().slice(0, WORKSPACE_NAME_MAX_LENGTH);
  const authApi = getAuth().api;

  const organization = await authApi.createOrganization({
    body: {
      name: name || FALLBACK_WORKSPACE_NAME,
      slug: buildWorkspaceSlug(name || FALLBACK_WORKSPACE_NAME),
      userId: args.userId,
    },
  });

  if (!organization?.id) {
    throw new AppError("INTERNAL_ERROR", "Failed to create the workspace");
  }

  await switchWorkspace({
    userId: args.userId,
    organizationId: organization.id,
    headers: args.headers,
  });

  return { id: organization.id, name: organization.name };
}

/**
 * Move the caller into one of their workspaces.
 *
 * Membership is re-checked here rather than trusted from the client: the id
 * arrives in a request body, and setting it as active is what every later
 * request's tenant scoping reads.
 *
 * Both writes matter. `setActiveOrganization` moves the current session;
 * `setLastActiveOrganization` is what makes the choice survive signing out —
 * the session hook reads it on the next sign-in.
 */
async function switchWorkspace(args: {
  userId: string;
  organizationId: string;
  headers: Headers;
}) {
  const role = await AuthRepository.getMembershipRole(
    args.userId,
    args.organizationId,
  );

  if (!role) {
    throw new AppError("NOT_FOUND");
  }

  await getAuth().api.setActiveOrganization({
    headers: args.headers,
    body: { organizationId: args.organizationId },
  });

  await AuthRepository.setLastActiveOrganization(
    args.userId,
    args.organizationId,
  );

  return { organizationId: args.organizationId, role };
}

export const WorkspaceService = {
  listWorkspaces,
  createWorkspace,
  switchWorkspace,
} as const;
