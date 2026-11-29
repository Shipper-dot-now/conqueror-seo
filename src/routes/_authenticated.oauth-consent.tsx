import { createFileRoute } from "@tanstack/react-router";
import { Wordmark } from "@/client/components/Wordmark";
import { Check, Database, KeyRound, User } from "lucide-react";
import { useEffect, useState } from "react";
import { useSession } from "@/lib/auth-client";
import { getOAuthRedirectHost } from "@/lib/oauth-resource";

export const Route = createFileRoute("/_authenticated/oauth-consent")({
  component: OAuthConsentPage,
});

const SCOPES = [
  {
    icon: Database,
    label: "Read your Conqueror data",
    description: "Projects, keyword reports, and audit results.",
  },
  {
    icon: KeyRound,
    label: "Act on your behalf via MCP",
    description: "Run tools and write results back to your workspace.",
  },
];

function OAuthConsentPage() {
  const { data: session } = useSession();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Read after mount: the query lives on window.location, which the server
  // render doesn't have.
  const [redirectHost, setRedirectHost] = useState<string | null>(null);

  const userEmail = session?.user?.email ?? null;

  useEffect(() => {
    setRedirectHost(getOAuthRedirectHost(window.location.search));
  }, []);

  async function respond(accept: boolean) {
    setError(null);
    setIsSubmitting(true);
    const response = await fetch("/api/oauth/consent", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        accept,
        query: window.location.search,
      }),
    });
    const data: {
      redirectTo?: string;
      error?: string;
    } = await response.json();

    if (!response.ok) {
      setError(data.error ?? "Unable to complete authorization.");
      setIsSubmitting(false);
      return;
    }

    if (data.redirectTo) {
      window.location.assign(data.redirectTo);
      return;
    }

    setError("Authorization response did not include a redirect URL.");
    setIsSubmitting(false);
  }

  return (
    <div className="w-full max-w-md rounded-2xl border border-base-300 bg-base-100 p-8 shadow-sm">
      <div className="flex flex-col items-center text-center">
        <Wordmark className="text-lg" />
        <h1 className="mt-5 text-xl font-semibold">Authorize MCP access</h1>
        <p className="mt-2 text-sm text-base-content/70">
          {redirectHost ? (
            <>
              An app at{" "}
              <span className="font-semibold text-base-content">
                {redirectHost}
              </span>{" "}
              is requesting access to your Conqueror workspace.
            </>
          ) : (
            "An MCP client is requesting access to your Conqueror workspace."
          )}
        </p>
        {redirectHost ? (
          <p className="mt-1 text-xs text-base-content/60">
            After you authorize, you will be sent back to {redirectHost}.
          </p>
        ) : null}
      </div>

      {userEmail ? (
        <div className="mt-6 flex items-center gap-3 rounded-lg border border-base-300 bg-base-200/50 px-3 py-2 text-sm">
          <div className="flex size-7 items-center justify-center rounded-full bg-base-300">
            <User className="size-4" />
          </div>
          <div className="flex-1">
            <div className="text-xs text-base-content/60">Signed in as</div>
            <div className="font-medium">{userEmail}</div>
          </div>
        </div>
      ) : null}

      <div className="mt-6">
        <div className="text-xs font-medium uppercase tracking-wide text-base-content/60">
          This will allow it to
        </div>
        <ul className="mt-3 space-y-3">
          {SCOPES.map((scope) => (
            <li key={scope.label} className="flex gap-3">
              <Check className="mt-0.5 size-4 shrink-0 text-primary" />
              <div>
                <div className="text-sm font-medium">{scope.label}</div>
                <div className="text-xs text-base-content/60">
                  {scope.description}
                </div>
              </div>
            </li>
          ))}
        </ul>
      </div>

      {error ? (
        <div className="mt-6 rounded-lg border border-error/30 bg-error/10 px-3 py-2 text-sm text-error">
          {error}
        </div>
      ) : null}

      <div className="mt-8 flex gap-2">
        <button
          type="button"
          className="btn btn-ghost flex-1"
          disabled={isSubmitting}
          onClick={() => void respond(false)}
        >
          Cancel
        </button>
        <button
          type="button"
          className="btn btn-primary flex-1"
          disabled={isSubmitting}
          onClick={() => void respond(true)}
        >
          {isSubmitting ? "Authorizing..." : "Authorize"}
        </button>
      </div>

      <p className="mt-6 text-center text-xs text-base-content/50">
        You can revoke access at any time in Settings.
      </p>
    </div>
  );
}
