import { and, count, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { apiKeys, member, user } from "@/db/schema";

type ApiKeyRow = typeof apiKeys.$inferSelect;

async function insert(input: {
  id: string;
  organizationId: string;
  userId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
}): Promise<ApiKeyRow> {
  const [row] = await db.insert(apiKeys).values(input).returning();
  if (!row) {
    throw new Error("Failed to insert api_key");
  }
  return row;
}

/** The caller's own keys in one workspace, newest first. */
async function listForUser(
  organizationId: string,
  userId: string,
): Promise<ApiKeyRow[]> {
  return db
    .select()
    .from(apiKeys)
    .where(
      and(
        eq(apiKeys.organizationId, organizationId),
        eq(apiKeys.userId, userId),
      ),
    )
    .orderBy(desc(apiKeys.createdAt));
}

async function countForUser(
  organizationId: string,
  userId: string,
): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(apiKeys)
    .where(
      and(
        eq(apiKeys.organizationId, organizationId),
        eq(apiKeys.userId, userId),
      ),
    );
  return row?.value ?? 0;
}

/** Deletes one of the caller's own keys. Returns whether a row was removed. */
async function deleteForUser(
  id: string,
  organizationId: string,
  userId: string,
): Promise<boolean> {
  const deleted = await db
    .delete(apiKeys)
    .where(
      and(
        eq(apiKeys.id, id),
        eq(apiKeys.organizationId, organizationId),
        eq(apiKeys.userId, userId),
      ),
    )
    .returning({ id: apiKeys.id });
  return deleted.length > 0;
}

/**
 * Resolves a key hash to its owner, plus whether the owner still has a
 * `member` row in the key's workspace. Membership is read live on every call,
 * not at creation; ApiKeyService decides what counts as still belonging.
 */
async function findByHash(keyHash: string) {
  const [row] = await db
    .select({
      id: apiKeys.id,
      organizationId: apiKeys.organizationId,
      userId: apiKeys.userId,
      userEmail: user.email,
      lastUsedAt: apiKeys.lastUsedAt,
      memberId: member.id,
    })
    .from(apiKeys)
    .innerJoin(user, eq(user.id, apiKeys.userId))
    .leftJoin(
      member,
      and(
        eq(member.userId, apiKeys.userId),
        eq(member.organizationId, apiKeys.organizationId),
      ),
    )
    .where(eq(apiKeys.keyHash, keyHash))
    .limit(1);
  return row ?? null;
}

async function touchLastUsed(id: string, lastUsedAt: string): Promise<void> {
  await db.update(apiKeys).set({ lastUsedAt }).where(eq(apiKeys.id, id));
}

export const ApiKeyRepository = {
  insert,
  listForUser,
  countForUser,
  deleteForUser,
  findByHash,
  touchLastUsed,
};
