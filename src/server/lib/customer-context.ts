import type { EnsuredUserContext } from "@/middleware/ensure-user/types";

/**
 * Who a provider call (DataForSEO, Search Console, ...) is made for. Threaded
 * through the services so every call is scoped to the caller's organization
 * and, when there is one, project.
 */
export type CustomerContext = Pick<
  EnsuredUserContext,
  "organizationId" | "userEmail" | "userId"
> & {
  projectId?: string;
};
