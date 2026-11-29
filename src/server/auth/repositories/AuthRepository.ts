import { and, asc, eq, gt } from "drizzle-orm";
import { db } from "@/db";
import {
  invitation,
  member,
  organization,
  user as authUser,
} from "@/db/schema";
import {
  parseOrganizationRole,
  type OrganizationRole,
} from "@/shared/organization-roles";

type DelegatedOrganizationInput = {
  id: string;
  name: string;
  slug: string;
};

async function upsertDelegatedOrganization(input: DelegatedOrganizationInput) {
  await db
    .insert(organization)
    .values({
      id: input.id,
      name: input.name,
      slug: input.slug,
      logo: null,
      createdAt: new Date(),
      metadata: null,
    })
    .onConflictDoUpdate({
      target: organization.id,
      set: {
        name: input.name,
        slug: input.slug,
      },
    });
}

async function findFirstOrganizationIdForUser(userId: string) {
  const [existingMembership] = await db
    .select({ organizationId: member.organizationId })
    .from(member)
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt))
    .limit(1);

  return existingMembership?.organizationId ?? null;
}

/**
 * The caller's role in one workspace, or null when they are not a member.
 *
 * Null is meaningful and must not be flattened to a default role: it is how a
 * removed member is caught. `session.activeOrganizationId` outlives the
 * membership it points at (it is written into the session row and served from a
 * 5-minute cookie cache), so the membership row is the only live proof that
 * someone still belongs to the workspace their session names.
 */
async function getMembershipRole(
  userId: string,
  organizationId: string,
): Promise<OrganizationRole | null> {
  const [membership] = await db
    .select({ role: member.role })
    .from(member)
    .where(
      and(eq(member.userId, userId), eq(member.organizationId, organizationId)),
    )
    .limit(1);

  return membership ? parseOrganizationRole(membership.role) : null;
}

/**
 * Whether this address has been invited somewhere and hasn't acted on it yet.
 *
 * Used at signup to decide against minting a personal workspace for someone who
 * is only here because a teammate invited them — see the session hook in
 * lib/auth.ts. Email is compared lowercased because invitations are addressed
 * by hand and `Sam@` should still match the account created as `sam@`.
 */
async function hasPendingInvitation(email: string, now: Date) {
  const [pending] = await db
    .select({ id: invitation.id })
    .from(invitation)
    .where(
      and(
        eq(invitation.email, email.trim().toLowerCase()),
        eq(invitation.status, "pending"),
        gt(invitation.expiresAt, now),
      ),
    )
    .limit(1);

  return Boolean(pending);
}

async function getHostedUser(userId: string) {
  return db.query.user.findFirst({
    columns: {
      id: true,
      email: true,
      name: true,
      lastActiveOrganizationId: true,
    },
    where: eq(authUser.id, userId),
  });
}

/**
 * Remember which workspace someone is working in, so their next sign-in opens
 * there. Written on switch; read by the session hook, which re-checks
 * membership before honouring it.
 */
async function setLastActiveOrganization(
  userId: string,
  organizationId: string,
) {
  await db
    .update(authUser)
    .set({ lastActiveOrganizationId: organizationId })
    .where(eq(authUser.id, userId));
}

export const AuthRepository = {
  upsertDelegatedOrganization,
  findFirstOrganizationIdForUser,
  getMembershipRole,
  hasPendingInvitation,
  getHostedUser,
  setLastActiveOrganization,
} as const;
