import { createFileRoute, notFound } from "@tanstack/react-router";
import { TeamSettings } from "@/client/features/workspaces/TeamSettings";
import { isHostedClientAuthMode } from "@/lib/auth-mode";

export const Route = createFileRoute("/_app/settings/team")({
  beforeLoad: () => {
    // Self-hosted (Cloudflare Access, local) derives one workspace per user and
    // never writes membership rows, so there is no team to manage — the section
    // is absent there rather than empty. See ensure-user/delegated.ts.
    if (!isHostedClientAuthMode()) {
      throw notFound();
    }
  },
  component: TeamSettings,
});
