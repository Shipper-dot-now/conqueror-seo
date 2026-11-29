# Contributing to Conqueror

Thanks for helping. Bug reports, fixes, new research tools and docs improvements are all welcome.

## Getting set up

Follow [docs/LOCAL_DEVELOPMENT.md](docs/LOCAL_DEVELOPMENT.md). You need Node 22.18+, pnpm and, for real data, a DataForSEO key. The test suite runs without any keys.

## Before you open a pull request

```bash
pnpm ci:check   # prettier, knip, tsc, oxlint
pnpm test       # vitest
```

- Keep pull requests focused on one change, and describe what it does and how you tested it.
- Tests must never call DataForSEO, Google or any other paid or external API. Mock the client.
- Database changes go in both dialects (`src/db/*.schema.ts` and `src/db/pg/*.schema.ts`), with migrations from `pnpm db:generate`.
- New MCP tools need a title, a description and explicit safety annotations; `src/server/mcp/tool-surface.test.ts` checks this.
- UI changes: include a screenshot in the pull request.

## Reporting bugs and security issues

Open a [GitHub issue](https://github.com/Shipper-dot-now/conqueror-seo/issues) for bugs and feature requests. For a security problem, use GitHub's private vulnerability reporting on this repository instead of a public issue.

## License of contributions

By contributing you agree that your contribution is licensed under the [GNU AGPL v3.0](LICENSE), the license of this repository.
