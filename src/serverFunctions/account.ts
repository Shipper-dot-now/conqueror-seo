import { createServerFn } from "@tanstack/react-start";
import { AccountService } from "@/server/features/account/AccountService";
import { requireAuthenticatedContext } from "@/serverFunctions/middleware";
import { deleteAccountSchema } from "@/types/schemas/account";

/**
 * Not gated on a workspace role: the account is the user's own, whatever role
 * they hold in the workspace they happen to be in. Workspace-level safety
 * (never orphaning teammates) lives in the service.
 */
export const deleteAccount = createServerFn({ method: "POST" })
  .middleware(requireAuthenticatedContext)
  .validator(deleteAccountSchema)
  .handler(async ({ data, context }) =>
    AccountService.deleteAccount({
      userId: context.userId,
      userEmail: context.userEmail,
      confirmEmail: data.confirmEmail,
    }),
  );
