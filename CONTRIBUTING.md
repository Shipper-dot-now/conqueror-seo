# Contributing to Conqueror

Thanks for helping. Bug reports, fixes, new research tools and docs improvements are all welcome.

Everyone taking part follows the [code of conduct](CODE_OF_CONDUCT.md).

New here? Issues labelled [`good first issue`](https://github.com/Shipper-dot-now/conqueror-seo/labels/good%20first%20issue) are small, well-scoped and a good way in.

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

Open a [GitHub issue](https://github.com/Shipper-dot-now/conqueror-seo/issues) for bugs and feature requests. For a security problem, follow [SECURITY.md](SECURITY.md) instead of opening a public issue.

## Contributor License Agreement

Before we can merge your first pull request, you sign the [Contributor License Agreement](CLA.md) (CLA). It takes one comment: the CLA bot posts the sentence to copy on your pull request, and the "cla" check turns green once you have signed. You sign once, and it covers all your future contributions.

The CLA is based on the Apache individual CLA, a common choice for open source projects that also run a hosted product. You keep the copyright in your work. You give the Conqueror project owner the right to use and relicense your contribution, including in the hosted version of Conqueror, which is how the hosted product and this repository can share code.

## License of contributions

Contributions are published in this repository under the [GNU AGPL v3.0](LICENSE), the license of this repository, as set out in the [CLA](CLA.md).
