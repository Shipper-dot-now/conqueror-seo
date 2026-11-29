import { z } from "zod";
import { WORKSPACE_NAME_MAX_LENGTH } from "@/shared/workspaces";

export const createWorkspaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Workspace name is required")
    .max(
      WORKSPACE_NAME_MAX_LENGTH,
      `Keep the name under ${WORKSPACE_NAME_MAX_LENGTH} characters`,
    ),
});

export const switchWorkspaceSchema = z.object({
  organizationId: z.string().min(1),
});
