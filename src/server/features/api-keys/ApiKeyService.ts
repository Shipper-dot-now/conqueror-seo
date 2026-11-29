import { AppError } from "@/server/lib/errors";
import { sha256Hex } from "@/server/lib/audit/ids";
import { ApiKeyRepository } from "@/server/features/api-keys/ApiKeyRepository";
import { getDelegatedOrganizationId } from "@/server/auth/delegated-organization";

// Every Conqueror API key starts with this, so the /mcp route can tell a key
// from an OAuth access token without a lookup, and secret scanners can match it.
const API_KEY_PREFIX = "cq_";
// Characters of the key kept in the clear for the list ("cq_AbC1dE2f").
const DISPLAY_PREFIX_LENGTH = API_KEY_PREFIX.length + 8;
// Generous for real use (one key per agent or script), small enough that a
// runaway script can't fill the table.
const MAX_KEYS_PER_USER = 25;
// lastUsedAt is a hint for the list, not an audit log: write it at most this
// often so a busy cron job doesn't turn every tool call into a DB write.
const LAST_USED_WRITE_INTERVAL_MS = 5 * 60 * 1000;

type ApiKeySummary = {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
};

type ApiKeyIdentity = {
  keyId: string;
  userId: string;
  userEmail: string;
  organizationId: string;
};

function toSummary(row: {
  id: string;
  name: string;
  keyPrefix: string;
  createdAt: string;
  lastUsedAt: string | null;
}): ApiKeySummary {
  return {
    id: row.id,
    name: row.name,
    keyPrefix: row.keyPrefix,
    createdAt: row.createdAt,
    lastUsedAt: row.lastUsedAt,
  };
}

/** 32 random bytes, base64url — 256 bits of entropy behind the prefix. */
export function generateApiKey(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const base64 = btoa(String.fromCharCode(...bytes));
  return (
    API_KEY_PREFIX +
    base64.replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "")
  );
}

export function looksLikeApiKey(token: string): boolean {
  return token.startsWith(API_KEY_PREFIX);
}

async function list(
  organizationId: string,
  userId: string,
): Promise<ApiKeySummary[]> {
  const rows = await ApiKeyRepository.listForUser(organizationId, userId);
  return rows.map(toSummary);
}

/**
 * Mints a key. The plaintext is in the return value and nowhere else — only
 * its hash is stored, so this is the one time anyone can see it.
 */
async function create(input: {
  organizationId: string;
  userId: string;
  name: string;
}): Promise<ApiKeySummary & { key: string }> {
  const existing = await ApiKeyRepository.countForUser(
    input.organizationId,
    input.userId,
  );
  if (existing >= MAX_KEYS_PER_USER) {
    throw new AppError(
      "VALIDATION_ERROR",
      `You can have up to ${MAX_KEYS_PER_USER} API keys. Revoke one you no longer use first.`,
    );
  }

  const key = generateApiKey();
  const row = await ApiKeyRepository.insert({
    id: crypto.randomUUID(),
    organizationId: input.organizationId,
    userId: input.userId,
    name: input.name,
    keyPrefix: key.slice(0, DISPLAY_PREFIX_LENGTH),
    keyHash: await sha256Hex(key),
  });
  return { ...toSummary(row), key };
}

async function revoke(input: {
  id: string;
  organizationId: string;
  userId: string;
}): Promise<void> {
  const deleted = await ApiKeyRepository.deleteForUser(
    input.id,
    input.organizationId,
    input.userId,
  );
  if (!deleted) {
    throw new AppError("NOT_FOUND", "API key not found");
  }
}

/**
 * The identity a presented key acts as, or null when the key is unknown,
 * revoked, or its owner is no longer in the workspace.
 */
async function authenticate(token: string): Promise<ApiKeyIdentity | null> {
  if (!looksLikeApiKey(token)) return null;

  const row = await ApiKeyRepository.findByHash(await sha256Hex(token));
  if (!row) return null;
  // Hosted workspaces need a live membership, so a key dies the moment its
  // owner leaves or is removed. A self-hosted workspace has no member rows: it
  // is the owner's own, keyed by their id.
  const stillBelongs =
    row.memberId !== null ||
    row.organizationId === getDelegatedOrganizationId(row.userId);
  if (!stillBelongs) return null;

  const now = Date.now();
  const lastUsed = row.lastUsedAt ? Date.parse(row.lastUsedAt) : 0;
  if (now - lastUsed > LAST_USED_WRITE_INTERVAL_MS) {
    try {
      await ApiKeyRepository.touchLastUsed(row.id, new Date(now).toISOString());
    } catch (error) {
      // A display hint; never fail the request over it.
      console.error("api-keys: touchLastUsed failed", error);
    }
  }

  return {
    keyId: row.id,
    userId: row.userId,
    userEmail: row.userEmail,
    organizationId: row.organizationId,
  };
}

export const ApiKeyService = {
  list,
  create,
  revoke,
  authenticate,
};
