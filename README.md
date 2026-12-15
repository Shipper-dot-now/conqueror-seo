<p align="center">
  <img src="public/logo.png" alt="Conqueror" width="96" height="96" />
</p>

<h1 align="center">Conqueror: open source Ahrefs+Semrush, Profound+Peec AI</h1>

<p align="center">
  <strong>SEO and AI citations in one toolkit, built for AI agents.</strong>
</p>

<p align="center">
  <a href="#quick-start-docker">Quick start</a> ·
  <a href="#connect-your-ai-agent-mcp">MCP setup</a> ·
  <a href="#self-hosting">Self-hosting</a> ·
  <a href="https://conquerorapp.com">Hosted version</a> ·
  <a href="CONTRIBUTING.md">Contributing</a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-FSL--1.1--ALv2-blue" alt="License: FSL-1.1-ALv2" /></a>
  <a href="https://github.com/Shipper-dot-now/conqueror-seo/actions/workflows/ci.yml"><img src="https://github.com/Shipper-dot-now/conqueror-seo/actions/workflows/ci.yml/badge.svg" alt="CI" /></a>
  <a href="#connect-your-ai-agent-mcp"><img src="https://img.shields.io/badge/MCP-29%20tools-black" alt="MCP: 29 tools" /></a>
  <a href="#quick-start-docker"><img src="https://img.shields.io/badge/self--host-Docker-2496ED" alt="Self-host with Docker" /></a>
</p>

<br />

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/hero-wow.png" />
    <img src="docs/images/hero-wow.gif" alt="Illustrative demo with a fictional brand. Before: ChatGPT, Claude and Perplexity recommend 6 competitors and the brand appears in 0 of 40 prompts, with 410 Google clicks a month. An AI agent runs Conqueror over MCP to find out why, then writes and ships the fixes. After: the brand is recommended first and appears in 22 of 40 prompts, and Google clicks grow to 1,940 a month." width="900" />
  </picture>
  <br />
  <sub>Illustrative demo with a fictional brand.</sub>
</p>

<br />

<p align="center">
  Self-host it for free, or use <a href="https://conquerorapp.com">hosted Conqueror</a> for Autopilot and zero setup.
</p>

---

Conqueror does the 2 jobs search now needs. Rank on Google: keyword research, competitor and backlink data, rank tracking and site audits. Get cited by AI: see where ChatGPT, Claude, Gemini, Perplexity and Google AI Overviews mention your brand, which sources they cite, and the prompts where they mention you but cite a competitor.

Every feature is also an MCP tool and a CLI command, and the core research is on a REST API too, so Claude, Codex, Cursor or your own scripts can run the research for you.

SEO data comes from a [DataForSEO](https://dataforseo.com/) account. Search Console and Analytics connect through a Google OAuth client, which is optional. Site audits crawl your site directly; only the optional Lighthouse scores use DataForSEO. Nothing else is required, and the open source build sends no telemetry.

<h4 align="center">Watch an agent audit a site over MCP</h4>

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="docs/images/hero.png" />
    <img src="docs/images/hero.gif" alt="An AI agent runs a Conqueror site audit of conquerorapp.com over MCP, then the results open in the Conqueror app" width="900" />
  </picture>
</p>

## What's inside

| Area               | What you get                                                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| Keyword research   | Ideas from seed keywords, volume, difficulty, CPC, intent, SERP analysis, saved keyword lists                                           |
| Domains            | Domain overview, ranked keywords, top pages, SERP competitors, keyword suggestions                                                      |
| Backlinks          | Backlink profile, referring domains, anchors, new and lost links                                                                        |
| Rank tracking      | Scheduled rank checks per domain, location, language and device                                                                         |
| Site audit         | Crawl up to 10,000 pages, technical SEO issues, Lighthouse scores                                                                       |
| AI search          | Brand mentions and cited sources in AI answers, share of voice, prompt explorer, citation gaps                                          |
| Local SEO          | Local business search, local SERPs, Google Business questions (through MCP and the API)                                                 |
| Google data        | Search Console performance (including Google AI Overviews and AI Mode), URL inspection, GA4 reports through MCP (your own OAuth client) |
| Agents and scripts | MCP server at `/mcp`, REST API at `/api/v1`, API keys, a [CLI](cli/README.md)                                                           |
| Teams              | Projects and workspaces; Cloudflare Access or built-in accounts                                                                         |

## Quick start (Docker)

You need Docker and a DataForSEO API key ([how to get one](docs/DATAFORSEO_API_KEY.md)).

```bash
git clone https://github.com/Shipper-dot-now/conqueror-seo.git && cd conqueror-seo
echo "DATAFORSEO_API_KEY=$(printf '%s' 'LOGIN:PASSWORD' | base64 | tr -d '\n')" > .env
docker compose up -d
```

Replace `LOGIN:PASSWORD` with your DataForSEO login and API password, then open [http://localhost:3001](http://localhost:3001). Compose pulls a prebuilt image (about 150 MB, amd64 and arm64), so the app is up in seconds and restarts in seconds. Every setting in `.env` is read at runtime: edit it and run `docker compose up -d` again.

Docker runs in `local_noauth` mode: you are signed in as a local admin and there is no login screen. It listens on `127.0.0.1` only. Put your own auth in front before exposing it to a network. Details: [docs/SELF_HOSTING_DOCKER.md](docs/SELF_HOSTING_DOCKER.md).

## Connect your AI agent (MCP)

The MCP endpoint is `http://localhost:3001/mcp` (or `https://<your-host>/mcp`).

**Claude Code**

```bash
claude mcp add --transport http --scope user conqueror http://localhost:3001/mcp
```

**Cursor, Claude Desktop and other clients** that take a JSON config:

```json
{
  "mcpServers": {
    "conqueror": {
      "url": "http://localhost:3001/mcp"
    }
  }
}
```

**Scripts, cron and agents without OAuth:** create an API key in the app under **Developers**, then send it as `Authorization: Bearer cq_...` to `/mcp` or to the REST API at `/api/v1`. The [CLI](cli/README.md) wraps the same tools: `CONQUEROR_URL=http://localhost:3001 CONQUEROR_API_KEY=cq_... npx @conquerorapp/cli tools`.

The app's **Developers** page shows ready-to-copy setup for each client, the full tool list and the REST endpoints. Behind Cloudflare Access, enable Managed OAuth first ([guide](docs/SELF_HOSTING_CLOUDFLARE_OPERATIONS.md#connect-the-mcp-server-through-cloudflare-access)).

Research tools call DataForSEO, which bills the account whose key you configured. The server tells agents to ask before large batches of lookups.

### Try it on Glama

[![conqueror-seo MCP server](https://glama.ai/mcp/servers/Shipper-dot-now/conqueror-seo/badges/score.svg)](https://glama.ai/mcp/servers/Shipper-dot-now/conqueror-seo)

Conqueror is listed on [Glama](https://glama.ai/mcp/servers/Shipper-dot-now/conqueror-seo). There you can browse its tools, check its quality score, and try the server online with the [MCP Inspector](https://glama.ai/mcp/inspector) before installing it.

### For AI agents reading this

- Endpoint: `POST /mcp` (streamable HTTP). Auth: none in `local_noauth`, Cloudflare Access OAuth in `cloudflare_access`, OAuth or a `cq_` API key in `hosted`. A `cq_` API key works in every mode.
- Start with `whoami` and `list_projects`; most tools take a `projectId`.
- Tools are research and reporting, plus a few writes (`create_project`, `save_keywords`, `run_site_audit`). None is destructive.
- Site audits are asynchronous: `run_site_audit`, then poll `get_audit_status`, then read `get_audit_issues` and `get_audit_pages`.
- Ready-made workflows (keyword research, clustering, competitor analysis, link prospecting) live in [`.agents/skills`](.agents/skills) and in [conqueror-skills](https://github.com/Shipper-dot-now/conqueror-skills).
- Working on this codebase: read [AGENTS.md](AGENTS.md).

## Self-hosting

| Option                                                | Best for                                  |
| ----------------------------------------------------- | ----------------------------------------- |
| [Docker](docs/SELF_HOSTING_DOCKER.md)                 | One machine, a home server, a private VPS |
| [Cloudflare Workers](docs/SELF_HOSTING_CLOUDFLARE.md) | Internet-facing, teams, free plan works   |
| [Local development](docs/LOCAL_DEVELOPMENT.md)        | Working on the code                       |

The Docker image is published at `ghcr.io/shipper-dot-now/conqueror-seo`: `latest` follows `main`, release tags such as `0.2.0` stay fixed. To build it yourself, see the commented `build` block in [`compose.yaml`](compose.yaml).

Optional add-ons:

- [Google Search Console](docs/SELF_HOSTING_GOOGLE_SEARCH_CONSOLE.md) and [Google Analytics](docs/SELF_HOSTING_GOOGLE_ANALYTICS.md) with your own Google OAuth client.
- [Postgres](docs/LOCAL_POSTGRES.md) instead of the default D1/SQLite.

Configuration lives in [`.env.example`](.env.example).

## Hosted version

[Conqueror](https://conquerorapp.com) is the hosted version. The hosted version adds Autopilot, managed keys and integrations, so there is nothing to set up and no separate DataForSEO account to fund.

|                                                            | Open source (this repo)    | [Hosted](https://conquerorapp.com) |
| ---------------------------------------------------------- | -------------------------- | ---------------------------------- |
| Keyword, domain and backlink research                      | Yes                        | Yes                                |
| Rank tracking, site audits, AI search, local SEO           | Yes                        | Yes                                |
| Search Console and Analytics                               | Yes, your own OAuth client | Yes, no OAuth setup                |
| MCP server, REST API, API keys, CLI                        | Yes                        | Yes                                |
| SEO data                                                   | Your DataForSEO account    | Included in your plan              |
| Setup, updates and backups                                 | You run it                 | Managed                            |
| Autopilot: scheduled articles and publishing               | No                         | Yes                                |
| In-app AI agent                                            | No, use your own over MCP  | Yes                                |
| Publishing to WordPress, Shopify, Ghost, Framer and GitHub | No                         | Yes                                |

## Tech stack

TanStack Start (React) on Cloudflare Workers, D1 or Postgres through Drizzle, Better Auth, Cloudflare Workflows for audits and rank checks, and the Model Context Protocol SDK.

## Contributing

Issues and pull requests are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md) for setup and the checks to run, and the [code of conduct](CODE_OF_CONDUCT.md).

Found a security problem? Please report it privately, as described in [SECURITY.md](SECURITY.md).

## Credits: built on OpenSEO

Conqueror started as a fork of [OpenSEO](https://github.com/every-app/open-seo) by Ben Senescu, an open-source SEO app released under the MIT License. Its foundation and many of the research and audit features come from OpenSEO, and we are grateful for it. Its original MIT copyright notice is kept in [NOTICE](NOTICE).

## License

Conqueror is open source under FSL ([Functional Source License, Version 1.1, ALv2 Future License](LICENSE), FSL-1.1-ALv2): free to use, self-host and modify; you can't offer it as a competing hosted service. Two years after each release, that release also becomes available under the Apache License 2.0.

The portions derived from OpenSEO remain under the MIT License; see [NOTICE](NOTICE). The CLI in [`cli/`](cli) is MIT.
