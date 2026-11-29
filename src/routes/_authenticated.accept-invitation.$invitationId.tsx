import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { AuthPageCard } from "@/client/features/auth/AuthPage";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { authClient } from "@/lib/auth-client";
import { switchWorkspace } from "@/serverFunctions/workspaces";
import { APP_NAME } from "@/shared/brand";
import {
  ORGANIZATION_ROLE_LABELS,
  parseOrganizationRole,
} from "@/shared/organization-roles";

/**
 * Where an invitation email lands.
 *
 * Under `_authenticated` rather than `_app` on purpose. The `_app` layout runs
 * the card wall and the onboarding redirect, and an invitee arriving here has
 * neither a subscription nor a completed onboarding — either gate would bounce
 * them away from the invitation they were just emailed, into a paywall for a
 * workspace they were never meant to pay for.
 *
 * `_authenticated` still handles the parts that should apply: signed out sends
 * them to sign-in with a redirect back here, and an unverified address sends
 * them to verify first.
 */
export const Route = createFileRoute(
  "/_authenticated/accept-invitation/$invitationId",
)({
  component: AcceptInvitationPage,
});

function AcceptInvitationPage() {
  const { invitationId } = Route.useParams();
  const navigate = useNavigate();
  const [actionError, setActionError] = useState<string>();

  const invitationQuery = useQuery({
    queryKey: ["invitation", invitationId],
    queryFn: async () => {
      const { data, error } = await authClient.organization.getInvitation({
        query: { id: invitationId },
      });
      if (error) {
        throw new Error(error.message ?? "INVITATION_UNAVAILABLE");
      }
      return data;
    },
    retry: false,
  });

  const acceptMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await authClient.organization.acceptInvitation({
        invitationId,
      });
      if (error) {
        throw new Error(error.message ?? "INVITATION_UNAVAILABLE");
      }

      // Accepting creates the membership but leaves the session pointed
      // wherever it already was. Switch through our own server function rather
      // than Better Auth's setActive so the choice is also persisted to the
      // user row — otherwise their next sign-in silently lands them somewhere
      // else and the invitation looks like it never worked.
      const organizationId = data?.invitation?.organizationId;
      if (organizationId) {
        await switchWorkspace({ data: { organizationId } });
      }

      return organizationId;
    },
    onSuccess: () => {
      // Full reload rather than a client navigation: the active workspace has
      // changed server-side, and every cached query in memory belongs to the
      // previous one.
      window.location.assign("/");
    },
    onError: (error) => setActionError(getStandardErrorMessage(error)),
  });

  const rejectMutation = useMutation({
    mutationFn: async () => {
      const { error } = await authClient.organization.rejectInvitation({
        invitationId,
      });
      if (error) {
        throw new Error(error.message ?? "INVITATION_UNAVAILABLE");
      }
    },
    onSuccess: () => void navigate({ to: "/", replace: true }),
    onError: (error) => setActionError(getStandardErrorMessage(error)),
  });

  const isBusy = acceptMutation.isPending || rejectMutation.isPending;
  const organizationName = invitationQuery.data?.organizationName;

  if (invitationQuery.isPending) {
    return (
      <AuthPageCard title="Checking your invitation">
        <div className="flex justify-center py-4">
          <span className="loading loading-spinner loading-md" />
        </div>
      </AuthPageCard>
    );
  }

  // One message for every unusable invitation — expired, already accepted,
  // revoked, or addressed to a different person. Distinguishing them would
  // confirm to a stranger holding a guessed id that a real invitation exists.
  if (invitationQuery.isError || !invitationQuery.data) {
    return (
      <AuthPageCard
        title="This invitation isn't available"
        helperText="It may have expired, already been used, or been withdrawn. Ask whoever invited you to send a new one."
      >
        <button
          type="button"
          className="btn btn-soft btn-auth w-full"
          onClick={() => void navigate({ to: "/", replace: true })}
        >
          Continue to {APP_NAME}
        </button>
      </AuthPageCard>
    );
  }

  return (
    <AuthPageCard
      title={
        organizationName ? `Join ${organizationName}` : "Join this workspace"
      }
      helperText={
        invitationQuery.data.inviterEmail
          ? `${invitationQuery.data.inviterEmail} invited you as a ${ORGANIZATION_ROLE_LABELS[
              parseOrganizationRole(invitationQuery.data.role)
            ].toLowerCase()}.`
          : undefined
      }
    >
      <div className="space-y-3">
        {actionError ? (
          <div className="alert alert-error">
            <span>{actionError}</span>
          </div>
        ) : null}

        <button
          type="button"
          className="btn btn-primary btn-auth w-full"
          disabled={isBusy}
          onClick={() => {
            setActionError(undefined);
            acceptMutation.mutate();
          }}
        >
          {acceptMutation.isPending ? "Joining..." : "Accept invitation"}
        </button>

        <button
          type="button"
          className="btn btn-ghost btn-auth w-full"
          disabled={isBusy}
          onClick={() => {
            setActionError(undefined);
            rejectMutation.mutate();
          }}
        >
          {rejectMutation.isPending ? "Declining..." : "Decline"}
        </button>
      </div>
    </AuthPageCard>
  );
}
