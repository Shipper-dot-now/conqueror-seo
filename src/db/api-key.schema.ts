import { sqliteTable, text, uniqueIndex, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { organization, user } from "./better-auth-schema";

// Personal API keys for agents and scripts that cannot run an OAuth flow — the
// Conqueror CLI, cron jobs, n8n, DeepSeek and similar. A key acts as the user
// who created it, inside the workspace it was created in, on the same /mcp
// endpoint OAuth clients use (see src/server/features/api-keys).
//
// Only a SHA-256 hash of the key is stored; the plaintext is shown once at
// creation. A key stops working the moment its owner leaves a hosted
// workspace, because every lookup re-checks `member` (ApiKeyService).
export const apiKeys = sqliteTable(
  "api_keys",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    // What the user called it ("n8n", "nightly cron").
    name: text("name").notNull(),
    // The first characters of the key, so the list can tell keys apart
    // without ever holding the secret ("cq_AbC1dE2f").
    keyPrefix: text("key_prefix").notNull(),
    // Hex SHA-256 of the full key. The only lookup path.
    keyHash: text("key_hash").notNull(),
    // Updated at most every few minutes; see ApiKeyService.authenticate.
    lastUsedAt: text("last_used_at"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(current_timestamp)`),
  },
  (table) => [
    uniqueIndex("api_keys_key_hash_idx").on(table.keyHash),
    index("api_keys_organization_user_idx").on(
      table.organizationId,
      table.userId,
    ),
  ],
);
