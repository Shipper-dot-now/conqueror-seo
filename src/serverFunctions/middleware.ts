import { createMiddleware } from "@tanstack/react-start";
import { z } from "zod";
import { AppError } from "@/server/lib/errors";
import { errorHandlingMiddleware } from "@/middleware/errorHandling";
import type { EnsuredUserContext } from "@/middleware/ensure-user/types";
import { ensureUserMiddleware } from "@/middleware/ensureUser";
import {
  canWrite,
  organizationRoleSchema,
  type OrganizationRole,
} from "@/shared/organization-roles";

const ensuredUserContextSchema: z.ZodType<EnsuredUserContext> = z.object({
  userId: z.string(),
  userEmail: z.string(),
  emailVerified: z.boolean(),
  organizationId: z.string(),
  role: organizationRoleSchema,
  project: z.any().optional(),
});

function getAuthenticatedContext(context: unknown): EnsuredUserContext {
  const result = ensuredUserContextSchema.safeParse(context);
  if (!result.success) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Authenticated server function context missing",
    );
  }
  return result.data;
}

export const globalServerFunctionMiddleware = [
  errorHandlingMiddleware,
  ensureUserMiddleware,
] as const;

const authenticatedContextMiddleware = createMiddleware({
  type: "function",
}).server(async ({ next, context }) => {
  const authenticatedContext = getAuthenticatedContext(context);

  return next({
    context: authenticatedContext,
  });
});

const projectContextMiddleware = createMiddleware({
  type: "function",
}).server(async ({ next, context }) => {
  const authenticatedContext = getAuthenticatedContext(context);

  if (!authenticatedContext.project) {
    throw new AppError(
      "INTERNAL_ERROR",
      "Project context missing from authenticated server function",
    );
  }

  return next({
    context: {
      ...authenticatedContext,
      project: authenticatedContext.project,
      projectId: authenticatedContext.project.id,
    },
  });
});

/**
 * The permission layer for server functions.
 *
 * Better Auth checks the role statements on its OWN organization endpoints and
 * nowhere else — it never sees a TanStack server function. So a role is only
 * enforced where one of the gates below is applied, and a mutating server
 * function that forgets one is open to every member of the workspace, Clients
 * included. Applying a gate is the enforcement; the role in context is not.
 *
 * Gates are deliberately per-function rather than a blanket "block writes"
 * rule: every server function here is `method: "POST"`, so there is no signal
 * to tell a read from a write automatically.
 */
function permissionMiddleware(
  isAllowed: (role: OrganizationRole) => boolean,
  deniedMessage: string,
) {
  return createMiddleware({ type: "function" }).server(
    async ({ next, context }) => {
      const { role } = getAuthenticatedContext(context);

      if (!isAllowed(role)) {
        throw new AppError("FORBIDDEN", deniedMessage);
      }

      // Pass the context through untouched instead of returning the parsed
      // copy: re-parsing would strip whatever an earlier middleware added
      // (projectId, from projectContextMiddleware) and silently un-narrow the
      // handler's context type.
      return next();
    },
  );
}

const writeAccessMiddleware = permissionMiddleware(
  canWrite,
  "Your access to this workspace is read-only",
);

export const requireAuthenticatedContext = [
  authenticatedContextMiddleware,
] as const;

export const requireProjectContext = [projectContextMiddleware] as const;

/** Any change to workspace state, and anything that calls a paid provider. */
export const requireWriteAccess = [
  authenticatedContextMiddleware,
  writeAccessMiddleware,
] as const;

/** The project-scoped counterpart — narrows to a project AND blocks Clients. */
export const requireProjectWriteAccess = [
  projectContextMiddleware,
  writeAccessMiddleware,
] as const;
