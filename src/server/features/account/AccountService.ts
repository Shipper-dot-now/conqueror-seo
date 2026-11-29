import { env } from "cloudflare:workers";
import { AccountRepository } from "@/server/features/account/AccountRepository";
import { AppError } from "@/server/lib/errors";

/** The signed-in user deleting their own account. */
async function deleteAccount(args: {
  userId: string;
  userEmail: string;
  confirmEmail: string;
}) {
  if (!emailsMatch(args.confirmEmail, args.userEmail)) {
    throw new AppError(
      "VALIDATION_ERROR",
      "The email you typed does not match your account.",
    );
  }

  await deleteUserAccount({
    userId: args.userId,
    email: args.userEmail,
    subject: "You're",
  });
}

function emailsMatch(typed: string, actual: string) {
  return typed.trim().toLowerCase() === actual.toLowerCase();
}

/**
 * Delete a user's account and everything that is only theirs.
 *
 * A workspace the user is alone in is deleted with them. A workspace with other
 * members survives — the user just leaves it — unless they are its only owner,
 * in which case nothing is deleted: removing them would leave teammates in a
 * workspace nobody can manage or pay for, so they have to hand it over or
 * remove the others first.
 *
 * Order matters. Storage that can't be reached through the database (R2
 * files, MCP grants in KV) is cleared first, best-effort, because each is keyed
 * by ids that only the rows about to be deleted can tell us. The rows go last,
 * in one atomic batch.
 */
async function deleteUserAccount(args: {
  userId: string;
  email: string;
  /** Who the blocked-deletion message is about. */
  subject: string;
}) {
  const memberships = await AccountRepository.listMemberships(args.userId);
  const blocking = memberships.filter(
    (m) => m.memberCount > 1 && m.role === "owner" && m.ownerCount === 1,
  );
  if (blocking.length > 0) {
    throw new AppError(
      "CONFLICT",
      `${args.subject} the only owner of ${blocking.map((m) => m.name).join(", ")}, which has other members. Make someone else an owner or remove the other members, then try again.`,
    );
  }

  const organizationIds = memberships
    .filter((m) => m.memberCount === 1)
    .map((m) => m.organizationId);
  const projectIds = await AccountRepository.listProjectIds(organizationIds);

  await Promise.all([
    bestEffort("R2 objects", () => deleteProjectObjects(projectIds)),
    bestEffort("MCP grants", () => deleteOAuthGrants(args.userId)),
  ]);

  await AccountRepository.deleteAccount({
    userId: args.userId,
    email: args.email,
    organizationIds,
  });
}

async function bestEffort(label: string, fn: () => Promise<unknown>) {
  try {
    await fn();
  } catch (error) {
    console.error(`[account-delete] could not clear ${label}`, error);
  }
}

/** Lighthouse reports, stored per project. */
async function deleteProjectObjects(projectIds: string[]) {
  for (const projectId of projectIds) {
    for (const prefix of [`site-audit/${projectId}/`]) {
      let cursor: string | undefined;
      do {
        const page = await env.R2.list({ prefix, cursor });
        if (page.objects.length > 0) {
          await env.R2.delete(page.objects.map((object) => object.key));
        }
        cursor = page.truncated ? page.cursor : undefined;
      } while (cursor);
    }
  }
}

/** MCP OAuth grants and tokens, keyed `grant:{userId}:…` / `token:{userId}:…`. */
async function deleteOAuthGrants(userId: string) {
  for (const prefix of [`grant:${userId}:`, `token:${userId}:`]) {
    let cursor: string | undefined;
    do {
      const page = await env.OAUTH_KV.list({ prefix, cursor });
      await Promise.all(page.keys.map((key) => env.OAUTH_KV.delete(key.name)));
      cursor = page.list_complete ? undefined : page.cursor;
    } while (cursor);
  }
}

export const AccountService = { deleteAccount } as const;
