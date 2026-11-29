import type { ProjectRepository } from "@/server/features/projects/repositories/ProjectRepository";
import type { OrganizationRole } from "@/shared/organization-roles";

export type EnsuredProject = NonNullable<
  Awaited<ReturnType<typeof ProjectRepository.getProjectForOrganization>>
>;

export type EnsuredUserContext = {
  userId: string;
  userEmail: string;
  // True when the user's email is verified (hosted) or auth is delegated
  // (Cloudflare Access / local), where there is no unverified state. Used to
  // gate paid onboarding spend behind verification.
  emailVerified: boolean;
  organizationId: string;
  // The caller's role in `organizationId`, proven against the member table on
  // every request rather than read off the session. Delegated modes report
  // "owner" — one user, one workspace, nobody to be junior to.
  role: OrganizationRole;
  project?: EnsuredProject;
};
