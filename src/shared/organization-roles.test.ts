import { describe, expect, it } from "vitest";
import {
  ASSIGNABLE_ORGANIZATION_ROLES,
  canManageBilling,
  canManageTeam,
  canWrite,
  organizationRoles,
  ORGANIZATION_ROLES,
  parseOrganizationRole,
  type OrganizationRole,
} from "./organization-roles";

describe("parseOrganizationRole", () => {
  it.each(ORGANIZATION_ROLES)("keeps the known role %s", (role) => {
    expect(parseOrganizationRole(role)).toBe(role);
  });

  it.each([
    ["an unknown role", "superadmin"],
    ["better-auth's default before this app defined roles", "guest"],
    ["an empty string", ""],
    ["null", null],
    ["undefined", undefined],
  ])("falls back to the least-privileged seat for %s", (_label, value) => {
    // Least privilege on purpose: showing someone too little is recoverable,
    // letting them spend money that isn't theirs is not.
    expect(parseOrganizationRole(value)).toBe("client");
  });
});

describe("permission predicates", () => {
  const expected: Record<
    OrganizationRole,
    { write: boolean; team: boolean; billing: boolean }
  > = {
    owner: { write: true, team: true, billing: true },
    admin: { write: true, team: true, billing: false },
    member: { write: true, team: false, billing: false },
    client: { write: false, team: false, billing: false },
  };

  it.each(ORGANIZATION_ROLES)(
    "matches the documented matrix for %s",
    (role) => {
      expect({
        write: canWrite(role),
        team: canManageTeam(role),
        billing: canManageBilling(role),
      }).toEqual(expected[role]);
    },
  );

  it("keeps billing narrower than team management", () => {
    // An admin runs the team but cannot move money — the whole reason the two
    // predicates are separate rather than one "is an admin" check.
    expect(canManageTeam("admin")).toBe(true);
    expect(canManageBilling("admin")).toBe(false);
  });
});

describe("role statements", () => {
  it("gives a client no statements at all", () => {
    // A Client that can `agent: run` would spend the workspace's credits, which
    // is the one thing a read-only seat must never do.
    const statements = organizationRoles.client.statements;
    for (const allowed of Object.values(statements)) {
      expect(allowed).toEqual([]);
    }
  });

  it("lets a member work but not administer", () => {
    const statements = organizationRoles.member.statements;
    expect(statements.website).toContain("create");
    expect(statements.agent).toContain("run");
    expect(statements.invitation).toEqual([]);
    expect(statements.providerCredentials).toEqual([]);
  });

  it("withholds workspace deletion and billing from an admin", () => {
    const statements = organizationRoles.admin.statements;
    expect(statements.organization).toContain("update");
    expect(statements.organization).not.toContain("delete");
    expect(statements.billing).toEqual(["read"]);
  });

  it("never offers owner as an assignable role", () => {
    // Ownership moves through its own transfer flow; handing it out from the
    // members dropdown would let an admin mint a second owner.
    expect(ASSIGNABLE_ORGANIZATION_ROLES).not.toContain("owner");
  });
});
