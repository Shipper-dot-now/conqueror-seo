/**
 * Account emails for the `hosted` auth mode: email verification, password
 * reset and workspace invitations.
 *
 * This build writes each message, link included, to the server log so a small
 * team can run hosted mode without an email provider. To send real mail,
 * replace the body of `deliver` with a call to your provider's HTTP API (from a
 * Worker, any provider with a fetch-based API works).
 */
async function deliver(message: { to: string; subject: string; text: string }) {
  console.info(
    `[auth-email] to=${message.to} subject="${message.subject}"\n${message.text}`,
  );
}

export function hasHostedAuthEmailConfig() {
  return true;
}

export async function sendHostedVerificationEmail(args: {
  email: string;
  confirmationUrl: string;
}) {
  await deliver({
    to: args.email,
    subject: "Confirm your email",
    text: `Confirm your email address: ${args.confirmationUrl}`,
  });
}

export async function sendHostedPasswordResetEmail(args: {
  email: string;
  resetUrl: string;
}) {
  await deliver({
    to: args.email,
    subject: "Reset your password",
    text: `Reset your password (link valid for 1 hour): ${args.resetUrl}`,
  });
}

export async function sendWorkspaceInvitationEmail(args: {
  email: string;
  invitedByName: string;
  organizationName: string;
  inviteUrl: string;
}) {
  await deliver({
    to: args.email,
    subject: `${args.invitedByName} invited you to ${args.organizationName}`,
    text: `${args.invitedByName} invited you to join ${args.organizationName}: ${args.inviteUrl}`,
  });
}
