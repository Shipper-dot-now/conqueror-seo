import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { KeyRound, Terminal } from "lucide-react";
import { toast } from "sonner";
import { getStandardErrorMessage } from "@/client/lib/error-messages";
import {
  CodeBlock,
  Collapsible,
  CopyButton,
} from "@/client/features/ai-mcp/SetupControls";
import {
  createApiKey,
  listApiKeys,
  revokeApiKey,
} from "@/serverFunctions/apiKeys";

const API_KEYS_QUERY_KEY = ["api-keys"];
const CLI_DOCS_URL =
  "https://github.com/Shipper-dot-now/conqueror-seo/blob/main/cli/README.md";

function formatDate(value: string | null) {
  if (!value) return "Never";
  // SQLite's current_timestamp has no zone marker; it is UTC.
  const normalized = /[zZ]|[+-]\d\d:?\d\d$/.test(value)
    ? value
    : `${value.replace(" ", "T")}Z`;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(undefined, {
        year: "numeric",
        month: "short",
        day: "numeric",
      });
}

// For agents and scripts that can't complete an OAuth MCP sign-in: DeepSeek,
// nanoclaw, cron, n8n. A key acts as the member who created it, in this
// workspace, against the same /mcp endpoint.
export function ApiKeysSection({ appOrigin }: { appOrigin: string }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [revealed, setRevealed] = useState<{ name: string; key: string }>();
  const [confirmingId, setConfirmingId] = useState<string>();

  const keysQuery = useQuery({
    queryKey: API_KEYS_QUERY_KEY,
    queryFn: () => listApiKeys(),
  });

  const invalidate = () =>
    queryClient.invalidateQueries({ queryKey: API_KEYS_QUERY_KEY });

  const create = useMutation({
    mutationFn: (keyName: string) => createApiKey({ data: { name: keyName } }),
    onSuccess: (created) => {
      setRevealed({ name: created.name, key: created.key });
      setName("");
      void invalidate();
    },
    onError: (error) =>
      toast.error(getStandardErrorMessage(error, "Could not create API key")),
  });

  const revoke = useMutation({
    mutationFn: (id: string) => revokeApiKey({ data: { id } }),
    onSuccess: () => {
      toast.success("API key revoked");
      setConfirmingId(undefined);
      void invalidate();
    },
    onError: (error) =>
      toast.error(getStandardErrorMessage(error, "Could not revoke API key")),
  });

  const isHosted = appOrigin === "https://winwith.conquerorapp.com";
  const envLines = isHosted
    ? "export CONQUEROR_API_KEY=cq_…"
    : `export CONQUEROR_API_KEY=cq_…\nexport CONQUEROR_URL=${appOrigin}`;
  const keys = keysQuery.data ?? [];

  return (
    <section>
      <h2 className="text-lg font-semibold text-base-content mb-2">
        API keys &amp; CLI
      </h2>
      <p className="text-sm text-base-content/70 mb-6">
        For agents and scripts that can't sign in with OAuth, such as DeepSeek,
        nanoclaw, cron jobs and n8n. A key acts as you in this workspace and
        runs every Conqueror tool from the terminal or any MCP client that sends
        a bearer header.
      </p>

      <form
        className="flex flex-col gap-2 sm:flex-row"
        onSubmit={(event) => {
          event.preventDefault();
          const trimmed = name.trim();
          if (trimmed) create.mutate(trimmed);
        }}
      >
        <input
          type="text"
          className="input input-bordered input-sm flex-1"
          placeholder="Key name, e.g. n8n or nightly cron"
          maxLength={60}
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label="API key name"
        />
        <button
          type="submit"
          className="btn btn-primary btn-sm"
          disabled={!name.trim() || create.isPending}
        >
          {create.isPending ? (
            <span className="loading loading-spinner loading-xs" />
          ) : (
            <KeyRound className="size-4" />
          )}
          Create key
        </button>
      </form>

      {revealed ? (
        <div
          role="status"
          className="mt-4 rounded-lg border border-success/40 bg-success/10 px-4 py-3.5"
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm font-medium text-base-content">
              "{revealed.name}" created. Copy it now; you won't see it again.
            </p>
            <CopyButton value={revealed.key} successMessage="API key copied" />
          </div>
          <code className="mt-2 block break-all font-mono text-sm text-base-content">
            {revealed.key}
          </code>
          <button
            type="button"
            className="btn btn-ghost btn-xs mt-2"
            onClick={() => setRevealed(undefined)}
          >
            Done
          </button>
        </div>
      ) : null}

      <div className="mt-4 overflow-hidden rounded-lg border border-base-300 bg-base-200">
        {keysQuery.isPending ? (
          <div className="flex justify-center py-6">
            <span className="loading loading-spinner loading-sm" />
          </div>
        ) : keys.length === 0 ? (
          <p className="px-4 py-4 text-sm text-base-content/60">
            No API keys yet.
          </p>
        ) : (
          <ul className="divide-y divide-base-300">
            {keys.map((key) => (
              <li
                key={key.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-medium text-base-content">
                    {key.name}
                  </p>
                  <p className="text-xs text-base-content/55">
                    <span className="font-mono">{key.keyPrefix}…</span>
                    {" · "}Created {formatDate(key.createdAt)}
                    {" · "}Last used {formatDate(key.lastUsedAt)}
                  </p>
                </div>
                {confirmingId === key.id ? (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      className="btn btn-ghost btn-xs"
                      onClick={() => setConfirmingId(undefined)}
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      className="btn btn-error btn-xs"
                      disabled={revoke.isPending}
                      onClick={() => revoke.mutate(key.id)}
                    >
                      Revoke now
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="btn btn-ghost btn-xs text-error"
                    onClick={() => setConfirmingId(key.id)}
                  >
                    Revoke
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-4 divide-y divide-base-300 overflow-hidden rounded-lg border border-base-300 bg-base-200">
        <Collapsible
          id="cli"
          title="Conqueror CLI"
          subtitle="Any agent, script or cron job"
          icon={<Terminal className="size-5" />}
        >
          <p className="text-sm text-base-content/70">
            Set your key, then run any tool. No install needed.
          </p>
          <CodeBlock
            code={`${envLines}\nnpx @conquerorapp/cli tools\nnpx @conquerorapp/cli list_projects`}
          />
          <p className="text-sm text-base-content/70">
            Arguments are flags named after the tool's arguments. Add{" "}
            <code className="font-mono">--json</code> for machine-readable
            output.
          </p>
          <CodeBlock
            code={`npx @conquerorapp/cli research_keywords --projectId <id> --seeds "seo tools,rank tracker" --json`}
          />
          <a
            className="link link-primary text-sm"
            href={CLI_DOCS_URL}
            target="_blank"
            rel="noreferrer"
          >
            CLI guide
          </a>
        </Collapsible>
        <Collapsible
          id="bearer-mcp"
          title="MCP with a bearer header"
          subtitle="n8n MCP Client, DeepSeek, nanoclaw and others"
          icon={<KeyRound className="size-5" />}
        >
          <p className="text-sm text-base-content/70">
            Clients that let you set headers instead of signing in can use the
            key directly against the MCP server URL:
          </p>
          <CodeBlock
            code={`URL:     ${appOrigin}/mcp\nHeader:  Authorization: Bearer cq_…`}
          />
        </Collapsible>
      </div>
    </section>
  );
}
