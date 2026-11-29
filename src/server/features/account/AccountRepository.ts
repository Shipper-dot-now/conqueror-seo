import { eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { runBatch } from "@/db/runBatch";
import {
  invitation,
  member,
  organization,
  projects,
  user,
  verification,
} from "@/db/schema";
import { parseOrganizationRole } from "@/shared/organization-roles";

/**
 * Every workspace the user is in, with what deleting them would mean for it:
 * how many members it has and how many of them are owners.
 */
async function listMemberships(userId: string) {
  const rows = await db
    .select({
      organizationId: organization.id,
      name: organization.name,
      role: member.role,
      memberCount: sql<number>`(select count(*) from ${member} m where m.organization_id = ${organization.id})`,
      ownerCount: sql<number>`(select count(*) from ${member} m where m.organization_id = ${organization.id} and m.role = 'owner')`,
    })
    .from(member)
    .innerJoin(organization, eq(organization.id, member.organizationId))
    .where(eq(member.userId, userId));

  return rows.map((row) => ({
    ...row,
    role: parseOrganizationRole(row.role),
    // count(*) is a bigint on Postgres, which the driver hands back as a string.
    memberCount: Number(row.memberCount),
    ownerCount: Number(row.ownerCount),
  }));
}

async function listProjectIds(organizationIds: string[]) {
  if (organizationIds.length === 0) return [];
  const rows = await db
    .select({ id: projects.id })
    .from(projects)
    .where(inArray(projects.organizationId, organizationIds));
  return rows.map((row) => row.id);
}

/**
 * Delete the user, the workspaces only they belong to, and the rows keyed by
 * their email, in one atomic batch.
 *
 * Organization and user deletes cascade to everything that hangs off them
 * (projects and all project data, memberships, sessions, linked Google
 * accounts, connections). The email-keyed tables have no FK to the user, so
 * they are named here.
 */
async function deleteAccount(args: {
  userId: string;
  email: string;
  organizationIds: string[];
}) {
  const email = args.email.toLowerCase();
  await runBatch((tx) => [
    ...(args.organizationIds.length > 0
      ? [
          tx
            .delete(organization)
            .where(inArray(organization.id, args.organizationIds)),
        ]
      : []),
    tx.delete(user).where(eq(user.id, args.userId)),
    tx.delete(invitation).where(eq(invitation.email, email)),
    tx.delete(verification).where(eq(verification.identifier, email)),
  ]);
}

export const AccountRepository = {
  listMemberships,
  listProjectIds,
  deleteAccount,
} as const;
