import { createAccessControl } from "better-auth/plugins/access";
import { defaultStatements } from "better-auth/plugins/organization/access";
import { z } from "zod";

/**
 * Who can do what inside a workspace.
 *
 * An organization IS a workspace — "organization" is the auth/DB vocabulary,
 * "workspace" is what the product calls it. Roles live on the `member` row.
 *
 * Two enforcement layers read this file, which is why it is shared:
 *
 * 1. Better Auth's own org endpoints (invite, remove member, update org) check
 *    the `organization`/`member`/`invitation` statements automatically once the
 *    same `ac` + `roles` are passed to the plugin on both the server
 *    (auth-config.ts) and the client (auth-client.ts).
 * 2. Our TanStack server functions get NO such checking — Better Auth never
 *    sees them. The `website`/`connection`/`providerCredentials`/`billing`/
 *    `agent` statements below exist for the middleware in
 *    serverFunctions/middleware.ts, which is the only thing that enforces them.
 *
 * Adding a statement here does not protect anything on its own. Something has
 * to ask.
 */
const organizationStatements = {
  // Better Auth's built-ins. Spread rather than restated: its org endpoints
  // check these exact keys, so dropping one silently breaks those routes.
  ...defaultStatements,
  // Websites (the `projects` table) and everything scoped under one.
  website: ["create", "update", "delete"],
  // Per-site integrations a member connects for themselves: Search Console,
  // WordPress. Distinct from providerCredentials below, which is org-wide.
  connection: ["manage"],
  // Org-wide API keys (DataForSEO, AI provider) and the managed/own switch.
  // Money-adjacent and shared by everyone, so held above the Member line.
  providerCredentials: ["read", "manage"],
  billing: ["read", "manage"],
  // Anything that spends credits on the agent's behalf.
  agent: ["run"],
} as const;

export const organizationAc = createAccessControl(organizationStatements);

const owner = organizationAc.newRole({
  organization: ["update", "delete"],
  member: ["create", "update", "delete"],
  invitation: ["create", "cancel"],
  team: ["create", "update", "delete"],
  ac: ["create", "read", "update", "delete"],
  website: ["create", "update", "delete"],
  connection: ["manage"],
  providerCredentials: ["read", "manage"],
  billing: ["read", "manage"],
  agent: ["run"],
});

// Everything an Owner has minus the two things that should not survive a
// compromised or departing admin: deleting the workspace, and moving money.
const admin = organizationAc.newRole({
  organization: ["update"],
  member: ["create", "update", "delete"],
  invitation: ["create", "cancel"],
  team: ["create", "update", "delete"],
  ac: ["create", "read", "update", "delete"],
  website: ["create", "update", "delete"],
  connection: ["manage"],
  providerCredentials: ["read", "manage"],
  billing: ["read"],
  agent: ["run"],
});

// Full product use, no administration. Members do the actual SEO work, so they
// create sites, connect their own Search Console, and run the agent — they just
// cannot invite people, rotate the org's API keys, or touch the card.
const member = organizationAc.newRole({
  organization: [],
  member: [],
  invitation: [],
  team: [],
  ac: ["read"],
  website: ["create", "update", "delete"],
  connection: ["manage"],
  providerCredentials: [],
  billing: ["read"],
  agent: ["run"],
});

// The agency's client. Sees the work, changes nothing, spends nothing — note
// the absent `agent: ["run"]`, which is what keeps a read-only seat off the
// credit balance.
const client = organizationAc.newRole({
  organization: [],
  member: [],
  invitation: [],
  team: [],
  ac: [],
  website: [],
  connection: [],
  providerCredentials: [],
  billing: [],
  agent: [],
});

export const organizationRoles = { owner, admin, member, client };

export const ORGANIZATION_ROLES = [
  "owner",
  "admin",
  "member",
  "client",
] as const;
export const organizationRoleSchema = z.enum(ORGANIZATION_ROLES);
export type OrganizationRole = (typeof ORGANIZATION_ROLES)[number];

/** What an invite defaults to when the inviter doesn't choose. */
export const DEFAULT_ORGANIZATION_ROLE: OrganizationRole = "member";

/** Roles an Owner or Admin may hand out. Ownership transfer is its own flow. */
export const ASSIGNABLE_ORGANIZATION_ROLES = [
  "admin",
  "member",
  "client",
] as const satisfies readonly OrganizationRole[];

export const ORGANIZATION_ROLE_LABELS: Record<OrganizationRole, string> = {
  owner: "Owner",
  admin: "Admin",
  member: "Member",
  client: "Client",
};

export const ORGANIZATION_ROLE_DESCRIPTIONS: Record<OrganizationRole, string> =
  {
    owner: "Full access, including billing and deleting the workspace.",
    admin: "Manages the team and the work. No access to billing.",
    member: "Does the work: websites, research, and the agent. No team access.",
    client: "Read-only. Can view everything, change nothing.",
  };

/**
 * Narrow a stored role. `member.role` is a text column Better Auth writes, so
 * an unrecognised value is possible (a renamed role, a hand-edited row) and has
 * to resolve to something. It resolves to `client` — the least privileged seat
 * — because a wrong `client` shows someone too little, while a wrong `member`
 * lets them spend money that isn't theirs.
 */
export function parseOrganizationRole(
  value: string | null | undefined,
): OrganizationRole {
  return organizationRoleSchema.catch("client").parse(value);
}

/** Anything that mutates state or spends credits. Everyone but a Client. */
export function canWrite(role: OrganizationRole) {
  return role !== "client";
}

/** Invites, role changes, removals, and the org's own API keys. */
export function canManageTeam(role: OrganizationRole) {
  return role === "owner" || role === "admin";
}

/** The card, the plan, and top-ups. Owner only — see the Admin role above. */
export function canManageBilling(role: OrganizationRole) {
  return role === "owner";
}
