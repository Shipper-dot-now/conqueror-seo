import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getHostedUser: vi.fn(),
  findFirstOrganizationIdForUser: vi.fn(),
  getMembershipRole: vi.fn(),
  hasPendingInvitation: vi.fn(),
}));

vi.mock("@/server/auth/repositories/AuthRepository", () => ({
  AuthRepository: mocks,
}));

import {
  getOrCreateDefaultHostedOrganization,
  resolveSessionActiveOrganization,
} from "./default-hosted-organization";

const USER_ID = "user_1";
const NOW = new Date("2026-08-21T00:00:00.000Z");

function createOrganization() {
  return vi.fn().mockResolvedValue({ id: "org_created" });
}

beforeEach(() => {
  mocks.getHostedUser.mockResolvedValue({
    id: USER_ID,
    email: "sam@example.com",
    name: "Sam",
    lastActiveOrganizationId: null,
  });
  mocks.findFirstOrganizationIdForUser.mockResolvedValue(null);
  mocks.getMembershipRole.mockResolvedValue(null);
  mocks.hasPendingInvitation.mockResolvedValue(false);
});

describe("choosing which workspace a session opens in", () => {
  it("returns to the workspace the user was last in", async () => {
    mocks.getHostedUser.mockResolvedValue({
      id: USER_ID,
      email: "sam@example.com",
      lastActiveOrganizationId: "org_last",
    });
    mocks.getMembershipRole.mockResolvedValue("admin");
    // Their oldest membership is a different workspace — the point of the test
    // is that it does NOT win.
    mocks.findFirstOrganizationIdForUser.mockResolvedValue("org_oldest");

    const create = createOrganization();

    await expect(
      resolveSessionActiveOrganization(USER_ID, create, NOW),
    ).resolves.toBe("org_last");
    expect(create).not.toHaveBeenCalled();
  });

  it("falls back to the oldest membership when the remembered one is gone", async () => {
    mocks.getHostedUser.mockResolvedValue({
      id: USER_ID,
      email: "sam@example.com",
      lastActiveOrganizationId: "org_removed_from",
    });
    // No membership row: they were removed, or the workspace was deleted.
    mocks.getMembershipRole.mockResolvedValue(null);
    mocks.findFirstOrganizationIdForUser.mockResolvedValue("org_oldest");

    await expect(
      resolveSessionActiveOrganization(USER_ID, createOrganization(), NOW),
    ).resolves.toBe("org_oldest");
  });

  it("creates a personal workspace for an ordinary new signup", async () => {
    const create = createOrganization();

    await expect(
      resolveSessionActiveOrganization(USER_ID, create, NOW),
    ).resolves.toBe("org_created");
    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Sam's workspace",
        userId: USER_ID,
      }),
    );
  });

  it("creates nothing for someone who signed up from an invitation", async () => {
    mocks.hasPendingInvitation.mockResolvedValue(true);
    const create = createOrganization();

    // Null leaves the session without an active workspace until they accept.
    // Minting one here would leave every invitee with a second, unpaid
    // workspace sitting behind the card wall in their switcher forever.
    await expect(
      resolveSessionActiveOrganization(USER_ID, create, NOW),
    ).resolves.toBeNull();
    expect(create).not.toHaveBeenCalled();
    expect(mocks.hasPendingInvitation).toHaveBeenCalledWith(
      "sam@example.com",
      NOW,
    );
  });

  it("still prefers an existing membership over a pending invitation", async () => {
    // An existing customer invited to a second workspace keeps landing in the
    // one they already have; the invitation is theirs to accept, not a redirect.
    mocks.hasPendingInvitation.mockResolvedValue(true);
    mocks.findFirstOrganizationIdForUser.mockResolvedValue("org_existing");

    await expect(
      resolveSessionActiveOrganization(USER_ID, createOrganization(), NOW),
    ).resolves.toBe("org_existing");
    expect(mocks.hasPendingInvitation).not.toHaveBeenCalled();
  });
});

describe("getOrCreateDefaultHostedOrganization", () => {
  it("always produces a workspace, invitation pending or not", async () => {
    // The request-path resolver has no null branch: something has to scope the
    // request. Someone who reaches the app without accepting gets a workspace.
    mocks.hasPendingInvitation.mockResolvedValue(true);
    const create = createOrganization();

    await expect(
      getOrCreateDefaultHostedOrganization(USER_ID, create),
    ).resolves.toBe("org_created");
    expect(create).toHaveBeenCalled();
  });

  it("recovers the existing workspace when creation loses a race", async () => {
    const create = vi.fn().mockRejectedValue(new Error("slug already taken"));
    mocks.findFirstOrganizationIdForUser
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce("org_won_the_race");

    await expect(
      getOrCreateDefaultHostedOrganization(USER_ID, create),
    ).resolves.toBe("org_won_the_race");
  });
});
