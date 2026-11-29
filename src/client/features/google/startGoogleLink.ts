import { toast } from "sonner";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import { authClient } from "@/lib/auth-client";
import { isHostedClientAuthMode } from "@/lib/auth-mode";
import { startSelfHostedGscLink } from "@/serverFunctions/gsc";
import {
  GSC_OAUTH_PROVIDER_ID,
  googleScopesFor,
  type GoogleConnectTarget,
} from "@/shared/gsc";

/**
 * Kick off the Google OAuth grant behind Search Console and Analytics. On
 * success this redirects the whole page to Google's consent screen;
 * `callbackURL` is where Google returns the user afterward.
 *
 * One function and one grant for both integrations, with `target` deciding how
 * much of it to ask for. "both" is a single approval that connects everything;
 * the narrower targets exist so a button labelled "Connect Search Console" does
 * not also ask for Analytics. Connecting the other later adds its scope to the
 * same grant, so starting narrow costs the user nothing.
 *
 * Shared by both connection cards, their property pickers, the onboarding step,
 * and the re-engagement nudge, so the link/error/redirect flow stays in one
 * place — callers keep their own analytics/dismissal at the call site.
 */
export async function startGoogleLink(
  callbackURL: string,
  target: GoogleConnectTarget = "both",
): Promise<void> {
  try {
    const scopes = googleScopesFor(target);

    if (!isHostedClientAuthMode()) {
      const res = await startSelfHostedGscLink({
        data: { callbackURL, scopes },
      });
      window.location.href = res.url;
      return;
    }

    const res = await authClient.oauth2.link({
      providerId: GSC_OAUTH_PROVIDER_ID,
      callbackURL,
      scopes,
    });
    if (res.error) {
      toast.error(res.error.message ?? "Could not start Google sign-in");
      return;
    }
    if (res.data?.url) {
      window.location.href = res.data.url;
    }
  } catch (error) {
    toast.error(getStandardErrorMessage(error));
  }
}
