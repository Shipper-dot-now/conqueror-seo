import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { member, organization } from "@/db/schema";
import { parseOrganizationRole } from "@/shared/organization-roles";

/**
 * Every workspace this user belongs to, with the role they hold in each.
 *
 * Driven off `member` rather than `organization` so it can only ever return
 * workspaces the user is actually in — the switcher's list is also an
 * authorization boundary, not just a menu.
 */
async function listWorkspacesForUser(userId: string) {
  const rows = await db
    .select({
      id: organization.id,
      name: organization.name,
      slug: organization.slug,
      logo: organization.logo,
      role: member.role,
      joinedAt: member.createdAt,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt));

  return rows.map((row) => ({
    ...row,
    role: parseOrganizationRole(row.role),
  }));
}

async function countWorkspacesForUser(userId: string) {
  const rows = await db
    .select({ id: member.id })
    .from(member)
    .where(eq(member.userId, userId));

  return rows.length;
}

export const WorkspaceRepository = {
  listWorkspacesForUser,
  countWorkspacesForUser,
} as const;
