import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Analytics and Search Console share one Google grant, so disconnecting either
 * must not revoke the token the other still depends on. That coupling is
 * invisible at the call site — `Ga4Service.disconnect` reads like it only owns
 * Analytics state — which is exactly why it is pinned here.
 */

const mocks = vi.hoisted(() => {
  const deleteWhere = vi.fn();
  return {
    deleteWhere,
    dbDelete: vi.fn(() => ({ where: deleteWhere })),
    getByProjectId: vi.fn(),
    deleteByProjectId: vi.fn(),
    upsert: vi.fn(),
    ga4ExistsForConnectorAccount: vi.fn(),
    gscExistsForConnectorAccount: vi.fn(),
    createGa4Client: vi.fn(),
    listProperties: vi.fn(),
    listWebStreamUrls: vi.fn(),
    busiestHostname: vi.fn(),
    getUserInfoEmail: vi.fn(),
    getProjectForOrganization: vi.fn(),
    updateProjectDomain: vi.fn(),
    listGoogleGrantsWithScope: vi.fn(),
  };
});

vi.mock("cloudflare:workers", () => ({ env: {} }));
vi.mock("@/db", () => ({
  db: { delete: mocks.dbDelete },
}));
vi.mock("@/server/lib/ga4Client", () => ({
  createGa4Client: mocks.createGa4Client,
  Ga4ApiError: class Ga4ApiError extends Error {},
  Ga4TokenError: class Ga4TokenError extends Error {},
}));
vi.mock("@/server/features/google-oauth/grants", () => ({
  listGoogleGrantsWithScope: mocks.listGoogleGrantsWithScope,
  hasGoogleGrantWithScope: vi.fn(),
}));
vi.mock("@/server/features/projects/repositories/ProjectRepository", () => ({
  ProjectRepository: {
    getProjectForOrganization: mocks.getProjectForOrganization,
    updateProjectDomain: mocks.updateProjectDomain,
  },
}));
vi.mock("@/server/features/ga4/repositories/Ga4ConnectionRepository", () => ({
  Ga4ConnectionRepository: {
    getByProjectId: mocks.getByProjectId,
    deleteByProjectId: mocks.deleteByProjectId,
    upsert: mocks.upsert,
    existsForConnectorAccount: mocks.ga4ExistsForConnectorAccount,
  },
}));
vi.mock("@/server/features/gsc/repositories/GscConnectionRepository", () => ({
  GscConnectionRepository: {
    existsForConnectorAccount: mocks.gscExistsForConnectorAccount,
  },
}));

describe("Ga4Service.disconnect", () => {
  beforeEach(() => {
    mocks.getByProjectId.mockReset();
    mocks.deleteByProjectId.mockReset().mockResolvedValue(undefined);
    mocks.ga4ExistsForConnectorAccount.mockReset().mockResolvedValue(false);
    mocks.gscExistsForConnectorAccount.mockReset().mockResolvedValue(false);
    mocks.dbDelete.mockClear();
    mocks.deleteWhere.mockClear();
  });

  it("keeps the shared grant when Search Console still uses that account", async () => {
    mocks.getByProjectId.mockResolvedValue({
      connectedByUserId: "u1",
      ga4AccountId: "sub-b",
    });
    mocks.gscExistsForConnectorAccount.mockResolvedValue(true);
    const { Ga4Service } = await import("./Ga4Service");

    await Ga4Service.disconnect({ projectId: "p1", userId: "u1" });

    // Revoking here would disconnect Search Console from a project the user
    // never touched — the property mapping goes, the grant stays.
    expect(mocks.deleteByProjectId).toHaveBeenCalledWith("p1");
    expect(mocks.dbDelete).not.toHaveBeenCalled();
  });

  it("keeps the grant when another project's Analytics uses that account", async () => {
    mocks.getByProjectId.mockResolvedValue({
      connectedByUserId: "u1",
      ga4AccountId: "sub-b",
    });
    mocks.ga4ExistsForConnectorAccount.mockResolvedValue(true);
    const { Ga4Service } = await import("./Ga4Service");

    await Ga4Service.disconnect({ projectId: "p1", userId: "u1" });

    expect(mocks.dbDelete).not.toHaveBeenCalled();
  });

  it("unlinks the grant once neither integration uses that account", async () => {
    mocks.getByProjectId.mockResolvedValue({
      connectedByUserId: "u1",
      ga4AccountId: "sub-b",
    });
    const { Ga4Service } = await import("./Ga4Service");

    await Ga4Service.disconnect({ projectId: "p1", userId: "u1" });

    expect(mocks.ga4ExistsForConnectorAccount).toHaveBeenCalledWith(
      "u1",
      "sub-b",
    );
    expect(mocks.gscExistsForConnectorAccount).toHaveBeenCalledWith(
      "u1",
      "sub-b",
    );
    expect(mocks.dbDelete).toHaveBeenCalledTimes(1);
  });

  it("never revokes a grant when another member disconnects", async () => {
    mocks.getByProjectId.mockResolvedValue({
      connectedByUserId: "owner",
      ga4AccountId: "sub-b",
    });
    const { Ga4Service } = await import("./Ga4Service");

    await Ga4Service.disconnect({ projectId: "p1", userId: "other-member" });

    expect(mocks.deleteByProjectId).toHaveBeenCalledWith("p1");
    expect(mocks.dbDelete).not.toHaveBeenCalled();
  });
});

/**
 * Analytics can now be connected on its own, so it has to be able to give a
 * project its domain — otherwise an Analytics-only user reaches the app with
 * nothing keyed off `project.domain` working (backlinks, the WordPress site
 * URL prefill). Search Console does the same from its bound site, and the rule
 * is write-once: whichever binds first wins, and a domain already on the
 * project is never overwritten.
 */
describe("Ga4Service.setProperty domain derivation", () => {
  const input = {
    projectId: "p1",
    organizationId: "org1",
    propertyId: "123",
    accountId: "sub-b",
    userId: "u1",
  };

  beforeEach(() => {
    mocks.listGoogleGrantsWithScope
      .mockReset()
      .mockResolvedValue([{ id: "a", accountId: "sub-b" }]);
    mocks.listProperties
      .mockReset()
      .mockResolvedValue([{ propertyId: "123", displayName: "Acme" }]);
    mocks.getUserInfoEmail.mockReset().mockResolvedValue("a@example.com");
    mocks.listWebStreamUrls.mockReset().mockResolvedValue([]);
    mocks.busiestHostname.mockReset().mockResolvedValue(null);
    mocks.createGa4Client.mockReset().mockReturnValue({
      listProperties: mocks.listProperties,
      listWebStreamUrls: mocks.listWebStreamUrls,
      busiestHostname: mocks.busiestHostname,
      getUserInfoEmail: mocks.getUserInfoEmail,
    });
    mocks.upsert.mockReset().mockResolvedValue({ propertyId: "123" });
    mocks.getProjectForOrganization.mockReset();
    mocks.updateProjectDomain.mockReset().mockResolvedValue(undefined);
  });

  it("fills an empty project domain from the first web stream", async () => {
    mocks.getProjectForOrganization.mockResolvedValue({
      id: "p1",
      domain: null,
    });
    mocks.listWebStreamUrls.mockResolvedValue([
      "https://www.acme.com",
      "https://blog.acme.com",
    ]);
    const { Ga4Service } = await import("./Ga4Service");

    await Ga4Service.setProperty(input);

    expect(mocks.updateProjectDomain).toHaveBeenCalledWith(
      "p1",
      "org1",
      "acme.com",
    );
  });

  it("leaves a domain the project already has", async () => {
    // Whether it came from Search Console or the user typing it, it is not
    // ours to overwrite.
    mocks.getProjectForOrganization.mockResolvedValue({
      id: "p1",
      domain: "chosen.com",
    });
    mocks.listWebStreamUrls.mockResolvedValue(["https://other.com"]);
    const { Ga4Service } = await import("./Ga4Service");

    await Ga4Service.setProperty(input);

    expect(mocks.updateProjectDomain).not.toHaveBeenCalled();
  });

  it("falls back to the busiest hostname when no stream declares a URL", async () => {
    // Firebase creates web streams carrying a measurement id and no defaultUri,
    // so the configuration cannot answer where the site is -- traffic can.
    mocks.getProjectForOrganization.mockResolvedValue({
      id: "p1",
      domain: null,
    });
    mocks.listWebStreamUrls.mockResolvedValue([]);
    mocks.busiestHostname.mockResolvedValue("www.acme.com");
    const { Ga4Service } = await import("./Ga4Service");

    await Ga4Service.setProperty(input);

    expect(mocks.updateProjectDomain).toHaveBeenCalledWith(
      "p1",
      "org1",
      "acme.com",
    );
  });

  it("does not ask for traffic when a stream already declares a URL", async () => {
    // The declared URL is the owner's own answer; spending a Data API call to
    // second-guess it would be waste.
    mocks.getProjectForOrganization.mockResolvedValue({
      id: "p1",
      domain: null,
    });
    mocks.listWebStreamUrls.mockResolvedValue(["https://declared.com"]);
    const { Ga4Service } = await import("./Ga4Service");

    await Ga4Service.setProperty(input);

    expect(mocks.busiestHostname).not.toHaveBeenCalled();
    expect(mocks.updateProjectDomain).toHaveBeenCalledWith(
      "p1",
      "org1",
      "declared.com",
    );
  });

  it("binds the property anyway when neither source knows a URL", async () => {
    // An app-only property with no traffic. Not a reason to fail the bind.
    mocks.getProjectForOrganization.mockResolvedValue({
      id: "p1",
      domain: null,
    });
    const { Ga4Service } = await import("./Ga4Service");

    await expect(Ga4Service.setProperty(input)).resolves.toBeDefined();
    expect(mocks.updateProjectDomain).not.toHaveBeenCalled();
  });

  it("binds the property anyway when the stream lookup fails", async () => {
    mocks.getProjectForOrganization.mockResolvedValue({
      id: "p1",
      domain: null,
    });
    mocks.listWebStreamUrls.mockRejectedValue(new Error("admin api down"));
    const { Ga4Service } = await import("./Ga4Service");

    await expect(Ga4Service.setProperty(input)).resolves.toBeDefined();
    expect(mocks.upsert).toHaveBeenCalled();
  });
});
