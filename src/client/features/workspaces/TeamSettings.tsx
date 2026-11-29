import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Mail, X } from "lucide-react";
import { Avatar } from "@/client/components/Avatar";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { authClient, useSession } from "@/lib/auth-client";
import { getWorkspaces } from "@/serverFunctions/workspaces";
import {
  ASSIGNABLE_ORGANIZATION_ROLES,
  canManageTeam,
  DEFAULT_ORGANIZATION_ROLE,
  ORGANIZATION_ROLE_DESCRIPTIONS,
  ORGANIZATION_ROLE_LABELS,
  parseOrganizationRole,
  type OrganizationRole,
} from "@/shared/organization-roles";

const MEMBERS_QUERY_KEY = ["workspace", "members"];
const INVITATIONS_QUERY_KEY = ["workspace", "invitations"];

/**
 * Team management for the active workspace.
 *
 * Reads and writes go through `authClient.organization.*` rather than our own
 * server functions: those endpoints already enforce the same role statements
 * this app defines (shared/organization-roles.ts), so routing them through a
 * server function would mean writing the permission checks a second time and
 * keeping the two in step.
 *
 * The exception is the role of the person looking at the page, which comes from
 * our own `getWorkspaces` — it is what decides which controls render at all.
 */
export function TeamSettings() {
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const [actionError, setActionError] = useState<string>();

  const workspacesQuery = useQuery({
    queryKey: ["workspaces"],
    queryFn: () => getWorkspaces(),
  });

  const activeWorkspace = workspacesQuery.data?.find(
    (workspace) => workspace.isActive,
  );
  const viewerRole = activeWorkspace?.role ?? "client";
  const viewerCanManage = canManageTeam(viewerRole);

  const membersQuery = useQuery({
    queryKey: MEMBERS_QUERY_KEY,
    queryFn: async () => {
      const { data, error } = await authClient.organization.listMembers();
      if (error) throw new Error(error.message ?? "INTERNAL_ERROR");
      return data?.members ?? [];
    },
  });

  const invitationsQuery = useQuery({
    queryKey: INVITATIONS_QUERY_KEY,
    // Pending invitations are only actionable by someone who can manage the
    // team, and the endpoint refuses everyone else — so don't ask on their
    // behalf and render an error they can do nothing about.
    enabled: viewerCanManage,
    queryFn: async () => {
      const { data, error } = await authClient.organization.listInvitations();
      if (error) throw new Error(error.message ?? "INTERNAL_ERROR");
      return (data ?? []).filter(
        (invitation) => invitation.status === "pending",
      );
    },
  });

  function refresh() {
    void queryClient.invalidateQueries({ queryKey: MEMBERS_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: INVITATIONS_QUERY_KEY });
  }

  const inviteMutation = useMutation({
    mutationFn: async (input: { email: string; role: OrganizationRole }) => {
      const { error } = await authClient.organization.inviteMember(input);
      if (error) throw new Error(error.message ?? "INTERNAL_ERROR");
    },
    onSuccess: refresh,
    onError: (error) => setActionError(getStandardErrorMessage(error)),
  });

  const updateRoleMutation = useMutation({
    mutationFn: async (input: { memberId: string; role: OrganizationRole }) => {
      const { error } = await authClient.organization.updateMemberRole(input);
      if (error) throw new Error(error.message ?? "INTERNAL_ERROR");
    },
    onSuccess: refresh,
    onError: (error) => setActionError(getStandardErrorMessage(error)),
  });

  const removeMemberMutation = useMutation({
    mutationFn: async (memberIdOrEmail: string) => {
      const { error } = await authClient.organization.removeMember({
        memberIdOrEmail,
      });
      if (error) throw new Error(error.message ?? "INTERNAL_ERROR");
    },
    onSuccess: refresh,
    onError: (error) => setActionError(getStandardErrorMessage(error)),
  });

  const cancelInvitationMutation = useMutation({
    mutationFn: async (invitationId: string) => {
      const { error } = await authClient.organization.cancelInvitation({
        invitationId,
      });
      if (error) throw new Error(error.message ?? "INTERNAL_ERROR");
    },
    onSuccess: refresh,
    onError: (error) => setActionError(getStandardErrorMessage(error)),
  });

  const members = membersQuery.data ?? [];
  const invitations = invitationsQuery.data ?? [];

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h2 className="text-lg font-semibold">Team</h2>
        <p className="text-sm text-base-content/60">
          Who can work in
          {activeWorkspace ? ` ${activeWorkspace.name}` : " this workspace"},
          and what they can do.
        </p>
      </header>

      {actionError ? (
        <div className="alert alert-error">
          <span>{actionError}</span>
        </div>
      ) : null}

      {viewerCanManage ? (
        <InviteForm
          isPending={inviteMutation.isPending}
          onInvite={(input) => {
            setActionError(undefined);
            inviteMutation.mutate(input);
          }}
        />
      ) : null}

      <section className="space-y-3">
        <h3 className="text-sm font-medium text-base-content/70">
          Members ({members.length})
        </h3>

        {membersQuery.isPending ? (
          <div className="flex justify-center py-6">
            <span className="loading loading-spinner loading-md" />
          </div>
        ) : (
          <ul className="divide-y divide-base-300 rounded-box border border-base-300">
            {members.map((member) => {
              const role = parseOrganizationRole(member.role);
              const isSelf = member.user?.id === session?.user?.id;
              // The owner's own row is never editable from here: demoting or
              // removing the last owner would leave the workspace with nobody
              // who can manage billing. Transferring ownership is its own flow.
              const isEditable = viewerCanManage && role !== "owner" && !isSelf;

              return (
                <li
                  key={member.id}
                  className="flex items-center gap-3 px-4 py-3"
                >
                  <Avatar
                    src={member.user?.image}
                    alt={member.user?.name || member.user?.email || "?"}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">
                      {member.user?.name || member.user?.email}
                      {isSelf ? (
                        <span className="ml-1.5 text-xs font-normal text-base-content/50">
                          (you)
                        </span>
                      ) : null}
                    </p>
                    <p className="truncate text-xs text-base-content/50">
                      {member.user?.email}
                    </p>
                  </div>

                  {isEditable ? (
                    <select
                      className="select select-sm select-bordered w-32"
                      value={role}
                      disabled={updateRoleMutation.isPending}
                      onChange={(event) => {
                        setActionError(undefined);
                        updateRoleMutation.mutate({
                          memberId: member.id,
                          role: parseOrganizationRole(event.target.value),
                        });
                      }}
                    >
                      {ASSIGNABLE_ORGANIZATION_ROLES.map((assignable) => (
                        <option key={assignable} value={assignable}>
                          {ORGANIZATION_ROLE_LABELS[assignable]}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className="badge badge-ghost badge-sm">
                      {ORGANIZATION_ROLE_LABELS[role]}
                    </span>
                  )}

                  {isEditable ? (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm btn-square"
                      aria-label={`Remove ${member.user?.email ?? "member"}`}
                      disabled={removeMemberMutation.isPending}
                      onClick={() => {
                        setActionError(undefined);
                        removeMemberMutation.mutate(member.id);
                      }}
                    >
                      <X className="size-4" />
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {viewerCanManage && invitations.length > 0 ? (
        <section className="space-y-3">
          <h3 className="text-sm font-medium text-base-content/70">
            Pending invitations ({invitations.length})
          </h3>
          <ul className="divide-y divide-base-300 rounded-box border border-base-300">
            {invitations.map((invitation) => (
              <li
                key={invitation.id}
                className="flex items-center gap-3 px-4 py-3"
              >
                <Mail className="size-4 shrink-0 text-base-content/40" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{invitation.email}</p>
                  <p className="text-xs text-base-content/50">
                    Invited as{" "}
                    {ORGANIZATION_ROLE_LABELS[
                      parseOrganizationRole(invitation.role)
                    ].toLowerCase()}
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  disabled={cancelInvitationMutation.isPending}
                  onClick={() => {
                    setActionError(undefined);
                    cancelInvitationMutation.mutate(invitation.id);
                  }}
                >
                  Cancel
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function InviteForm({
  isPending,
  onInvite,
}: {
  isPending: boolean;
  onInvite: (input: { email: string; role: OrganizationRole }) => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<OrganizationRole>(DEFAULT_ORGANIZATION_ROLE);

  return (
    <form
      className="space-y-3 rounded-box border border-base-300 p-4"
      onSubmit={(event) => {
        event.preventDefault();
        const trimmed = email.trim();
        if (!trimmed) return;
        onInvite({ email: trimmed, role });
        setEmail("");
      }}
    >
      <div className="flex flex-col gap-2 sm:flex-row">
        <input
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="teammate@company.com"
          className="input input-bordered flex-1"
          aria-label="Email address to invite"
        />
        <select
          className="select select-bordered sm:w-36"
          value={role}
          onChange={(event) =>
            setRole(parseOrganizationRole(event.target.value))
          }
          aria-label="Role"
        >
          {ASSIGNABLE_ORGANIZATION_ROLES.map((assignable) => (
            <option key={assignable} value={assignable}>
              {ORGANIZATION_ROLE_LABELS[assignable]}
            </option>
          ))}
        </select>
        <button
          type="submit"
          className="btn btn-primary"
          disabled={isPending || !email.trim()}
        >
          {isPending ? "Sending..." : "Invite"}
        </button>
      </div>
      <p className="text-xs text-base-content/50">
        {ORGANIZATION_ROLE_DESCRIPTIONS[role]}
      </p>
    </form>
  );
}
