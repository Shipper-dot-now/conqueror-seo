/**
 * Where an invitation email lands. Deliberately NOT under the `_app` layout,
 * so nothing in that layout can bounce an invitee away from the invitation
 * they were just emailed.
 */
const ACCEPT_INVITATION_ROUTE = "/accept-invitation";

export function buildAcceptInvitationPath(invitationId: string) {
  return `${ACCEPT_INVITATION_ROUTE}/${invitationId}`;
}

/** The name a workspace gets when someone creates one without naming it. */
export const FALLBACK_WORKSPACE_NAME = "New workspace";

/** Matches the workspace name input on both the create form and the server. */
export const WORKSPACE_NAME_MAX_LENGTH = 80;
