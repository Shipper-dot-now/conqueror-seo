import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { ApiKeyService } from "@/server/features/api-keys/ApiKeyService";
import {
  requireAuthenticatedContext,
  requireWriteAccess,
} from "@/serverFunctions/middleware";

// Personal keys: each member sees and revokes only the keys they created in the
// active workspace. A key acts as its creator, so it can never do more than
// the creator can through OAuth MCP.

export const listApiKeys = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .handler(async ({ context }) =>
    ApiKeyService.list(context.organizationId, context.userId),
  );

// Write access: a key runs paid research tools unattended, so read-only
// Clients don't get to mint one.
export const createApiKey = createServerFn({ method: "POST" })
  .middleware(requireWriteAccess)
  .validator(z.object({ name: z.string().trim().min(1).max(60) }))
  .handler(async ({ data, context }) =>
    ApiKeyService.create({
      organizationId: context.organizationId,
      userId: context.userId,
      name: data.name,
    }),
  );

export const revokeApiKey = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(z.object({ id: z.string().min(1) }))
  .handler(async ({ data, context }) => {
    await ApiKeyService.revoke({
      id: data.id,
      organizationId: context.organizationId,
      userId: context.userId,
    });
    return { revoked: true as const };
  });
