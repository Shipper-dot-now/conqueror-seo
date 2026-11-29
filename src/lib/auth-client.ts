import { createAuthClient } from "better-auth/react";
import {
  genericOAuthClient,
  inferAdditionalFields,
  organizationClient,
} from "better-auth/client/plugins";
import { userAdditionalFields } from "@/lib/auth-options";
import { getSignInHrefForLocation } from "@/lib/auth-redirect";
import { organizationAc, organizationRoles } from "@/shared/organization-roles";

export const authClient = createAuthClient({
  baseURL: typeof window !== "undefined" ? window.location.origin : "",
  plugins: [
    // Same ac/roles as the server (auth-config.ts). The client copy only powers
    // optimistic UI — `authClient.organization.hasPermission` deciding whether
    // to render an invite button — so drift between the two shows up as a
    // button that 403s rather than as a hole. The server is still the check.
    organizationClient({
      ac: organizationAc,
      roles: organizationRoles,
    }),
    genericOAuthClient(),
    inferAdditionalFields({ user: userAdditionalFields }),
  ],
});

export const { useSession } = authClient;

export function signOutAndRedirect() {
  const signInHref = getSignInHrefForLocation(window.location);
  void authClient.signOut({
    fetchOptions: {
      onSuccess: () => {
        window.location.assign(signInHref);
      },
    },
  });
}
