import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { WorkspaceService } from "@/server/features/workspaces/services/WorkspaceService";
import {
  requireAuthenticatedContext,
  requireWriteAccess,
} from "@/serverFunctions/middleware";
import {
  createWorkspaceSchema,
  switchWorkspaceSchema,
} from "@/types/schemas/workspaces";

export const getWorkspaces = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .handler(async ({ context }) =>
    WorkspaceService.listWorkspaces(context.userId, context.organizationId),
  );

/**
 * Creating a workspace is gated on write access rather than team access: a
 * Client who is read-only in someone else's workspace is still an ordinary
 * customer who may want their own. The gate reads the role in the workspace
 * they are currently in, so this only stops a read-only seat — which is the
 * point, since the new workspace would be billable.
 */
export const createWorkspace = createServerFn({ method: "POST" })
  .middleware(requireWriteAccess)
  .validator(createWorkspaceSchema)
  .handler(async ({ data, context }) =>
    WorkspaceService.createWorkspace({
      userId: context.userId,
      name: data.name,
      headers: getRequest().headers,
    }),
  );

export const switchWorkspace = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(switchWorkspaceSchema)
  .handler(async ({ data, context }) =>
    WorkspaceService.switchWorkspace({
      userId: context.userId,
      organizationId: data.organizationId,
      headers: getRequest().headers,
    }),
  );
