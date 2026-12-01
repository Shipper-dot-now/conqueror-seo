# Local Development

## Prerequisites

- Node.js 22.18 or newer
- pnpm (`corepack enable`, or install pnpm 10 directly)
- A DataForSEO API key for real data (see [`DATAFORSEO_API_KEY.md`](./DATAFORSEO_API_KEY.md)). The test suite does not need one.

## Setup

```bash
pnpm install
cp .env.example .env.local
# in .env.local: set DATAFORSEO_API_KEY, and set AUTH_MODE=local_noauth
pnpm run db:migrate:local
pnpm dev
```

Open `http://localhost:3001`. `AUTH_MODE=local_noauth` signs you in as a local admin (`admin@localhost`). Without it the app defaults to `cloudflare_access` and shows a "Missing Cloudflare Access configuration" error.

The dev server runs the Worker in Miniflare through the Cloudflare Vite plugin, so D1, KV, R2 and Workflows all run locally under `.wrangler/state`.

## Checks

```bash
pnpm test          # vitest, no network or paid calls
pnpm lint          # oxlint
pnpm types:check   # tsc
pnpm knip          # unused files, exports and dependencies
pnpm format:check  # prettier
```

`pnpm ci:check` runs everything CI runs except the tests.

## Database changes

Both dialects (D1/SQLite and Postgres) are kept in sync. When you change a table, edit `src/db/*.schema.ts` and `src/db/pg/*.schema.ts`, then run `pnpm db:generate` and commit both new migrations. `src/db/schema-parity.test.ts` fails if the two schemas drift. See [`LOCAL_POSTGRES.md`](./LOCAL_POSTGRES.md) to run against Postgres.

## Project layout

| Path                    | What lives there                                           |
| ----------------------- | ---------------------------------------------------------- |
| `src/routes/`           | TanStack Start routes (pages and API routes)               |
| `src/client/`           | React features, components and hooks                       |
| `src/serverFunctions/`  | TanStack server functions, the RPC layer the UI calls      |
| `src/server/features/`  | Services and repositories per feature                      |
| `src/server/mcp/`       | MCP server and tools (`/mcp`)                              |
| `src/server/api-v1/`    | REST API (`/api/v1`), backed by the same tools as MCP      |
| `src/server/workflows/` | Cloudflare Workflows: site audits and rank checks          |
| `src/server/lib/`       | Provider clients (DataForSEO, Google) and shared plumbing  |
| `src/db/`               | Drizzle schemas for D1 and Postgres                        |
| `cli/`                  | The `conqueror` command line client for the REST API       |
| `badseo/`               | A test site full of SEO mistakes, used to test site audits |

A request goes route, then server function (auth and project context in middleware), then service, then repository.
