import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

// What matters here is in the database: only the hash is stored, a key resolves
// through a live membership join, and revoke is scoped to its owner. Run
// against a real in-memory SQLite engine, with api_keys built from the shipped
// migration so the test also covers the SQL that will run in production.
const { client, testDb } = await vi.hoisted(async () => {
  const { createClient } = await import("@libsql/client");
  const { drizzle } = await import("drizzle-orm/libsql");
  const libsqlClient = createClient({ url: ":memory:" });
  return { client: libsqlClient, testDb: drizzle(libsqlClient) };
});

vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/db", () => ({ db: testDb }));

import {
  ApiKeyService,
  generateApiKey,
  looksLikeApiKey,
} from "./ApiKeyService";
import { sha256Hex } from "@/server/lib/audit/ids";

const ORG = "org_1";
const OTHER_ORG = "org_2";
const USER = "user_1";
const OTHER_USER = "user_2";

async function createTables() {
  await client.executeMultiple(`
    DROP TABLE IF EXISTS api_keys;
    DROP TABLE IF EXISTS member;
    DROP TABLE IF EXISTS user;
    DROP TABLE IF EXISTS organization;
    CREATE TABLE organization (id text PRIMARY KEY);
    CREATE TABLE user (id text PRIMARY KEY, email text NOT NULL);
    CREATE TABLE member (
      id text PRIMARY KEY,
      organization_id text NOT NULL,
      user_id text NOT NULL,
      role text NOT NULL,
      created_at integer NOT NULL
    );
  `);
  // Take only the api_keys statements from the initial migration, so the test
  // runs against the real DDL without the rest of the schema.
  const migration = readFileSync(
    join(process.cwd(), "drizzle/0000_init.sql"),
    "utf8",
  );
  for (const statement of migration.split("--> statement-breakpoint")) {
    if (/`api_keys`/.test(statement)) {
      await client.execute(statement);
    }
  }
  await client.executeMultiple(`
    INSERT INTO organization (id) VALUES ('${ORG}'), ('${OTHER_ORG}');
    INSERT INTO user (id, email) VALUES
      ('${USER}', 'one@example.com'), ('${OTHER_USER}', 'two@example.com');
    INSERT INTO member (id, organization_id, user_id, role, created_at) VALUES
      ('m1', '${ORG}', '${USER}', 'owner', 0),
      ('m2', '${ORG}', '${OTHER_USER}', 'member', 0);
  `);
}

describe("ApiKeyService", () => {
  beforeEach(createTables);

  it("generates prefixed, high-entropy keys", () => {
    const key = generateApiKey();
    expect(key).toMatch(/^cq_[A-Za-z0-9_-]{43}$/);
    expect(generateApiKey()).not.toBe(key);
    expect(looksLikeApiKey(key)).toBe(true);
    expect(looksLikeApiKey("eyJhbGciOi")).toBe(false);
  });

  it("stores only the hash and a display prefix", async () => {
    const created = await ApiKeyService.create({
      organizationId: ORG,
      userId: USER,
      name: "n8n",
    });

    const { rows } = await client.execute(
      "SELECT key_hash, key_prefix FROM api_keys",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.key_hash).toBe(await sha256Hex(created.key));
    expect(rows[0]?.key_prefix).toBe(created.key.slice(0, 11));
    expect(JSON.stringify(rows)).not.toContain(created.key);

    const listed = await ApiKeyService.list(ORG, USER);
    expect(listed).toEqual([
      expect.objectContaining({ id: created.id, name: "n8n" }),
    ]);
    expect(listed[0]).not.toHaveProperty("key");
  });

  it("authenticates a key as its creator and records last use", async () => {
    const { key, id } = await ApiKeyService.create({
      organizationId: ORG,
      userId: USER,
      name: "cron",
    });

    await expect(ApiKeyService.authenticate(key)).resolves.toEqual({
      keyId: id,
      userId: USER,
      userEmail: "one@example.com",
      organizationId: ORG,
    });
    const [listed] = await ApiKeyService.list(ORG, USER);
    expect(listed?.lastUsedAt).toEqual(expect.any(String));
  });

  it("rejects unknown and malformed keys", async () => {
    await expect(ApiKeyService.authenticate(generateApiKey())).resolves.toBe(
      null,
    );
    await expect(ApiKeyService.authenticate("not-a-key")).resolves.toBe(null);
  });

  it("stops working once the owner leaves the workspace", async () => {
    const { key } = await ApiKeyService.create({
      organizationId: ORG,
      userId: USER,
      name: "cron",
    });
    await client.execute("DELETE FROM member WHERE id = 'm1'");

    await expect(ApiKeyService.authenticate(key)).resolves.toBe(null);
  });

  // Self-hosted workspaces (local_noauth, Cloudflare Access) never get member
  // rows: the org is "delegated-<userId>" and belongs to that user outright.
  it("works in a self-hosted workspace that has no member rows", async () => {
    await client.executeMultiple(`
      INSERT INTO user (id, email) VALUES ('local-admin', 'admin@localhost');
      INSERT INTO organization (id) VALUES ('delegated-local-admin');
    `);
    const { key } = await ApiKeyService.create({
      organizationId: "delegated-local-admin",
      userId: "local-admin",
      name: "cron",
    });

    await expect(ApiKeyService.authenticate(key)).resolves.toMatchObject({
      userId: "local-admin",
      organizationId: "delegated-local-admin",
    });
  });

  it("does not treat another user's delegated workspace as owned", async () => {
    await client.execute(
      "INSERT INTO organization (id) VALUES ('delegated-someone-else')",
    );
    const { key } = await ApiKeyService.create({
      organizationId: "delegated-someone-else",
      userId: USER,
      name: "cron",
    });

    await expect(ApiKeyService.authenticate(key)).resolves.toBe(null);
  });

  it("revokes only the caller's own key", async () => {
    const { key, id } = await ApiKeyService.create({
      organizationId: ORG,
      userId: USER,
      name: "cron",
    });

    await expect(
      ApiKeyService.revoke({ id, organizationId: ORG, userId: OTHER_USER }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      ApiKeyService.revoke({ id, organizationId: OTHER_ORG, userId: USER }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(ApiKeyService.authenticate(key)).resolves.not.toBe(null);

    await ApiKeyService.revoke({ id, organizationId: ORG, userId: USER });
    await expect(ApiKeyService.authenticate(key)).resolves.toBe(null);
  });

  it("lists only the caller's keys in the active workspace", async () => {
    await ApiKeyService.create({
      organizationId: ORG,
      userId: USER,
      name: "a",
    });
    await ApiKeyService.create({
      organizationId: ORG,
      userId: OTHER_USER,
      name: "b",
    });

    const listed = await ApiKeyService.list(ORG, USER);
    expect(listed.map((key) => key.name)).toEqual(["a"]);
    await expect(ApiKeyService.list(OTHER_ORG, USER)).resolves.toEqual([]);
  });

  it("caps keys per user", async () => {
    for (let i = 0; i < 25; i++) {
      await ApiKeyService.create({
        organizationId: ORG,
        userId: USER,
        name: `k${i}`,
      });
    }
    await expect(
      ApiKeyService.create({ organizationId: ORG, userId: USER, name: "x" }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
});
