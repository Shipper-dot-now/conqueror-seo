# Changelog

Notable changes to Conqueror, newest first. Versions follow [semantic versioning](https://semver.org/). Each version's section here becomes its GitHub Release notes when its tag is pushed (`.github/workflows/release.yml`).

## [0.2.0] - 2026-12-15

### Added

- Google AI performance from Search Console: see how your site does in Google AI Overviews and AI Mode, next to all search. Search Console has a new "All search / Google AI" switch, and the dashboard shows a Google AI line with clicks and impressions when there is data.
- The `get_search_console_performance` MCP tool takes `scope: "generativeAi"` for the same data, so your AI agent can answer "how do I do in Google AI Overviews?".

### Changed

- Search Console shows country names instead of three-letter codes.
- CSV exports give CTR as a percentage in a "CTR (%)" column.

## [0.1.0] - 2026-12-01

The first open source release.

### Added

- Keyword research: ideas from seed keywords, volume, difficulty, CPC, intent, SERP analysis, saved lists.
- Domains and backlinks: domain overview, ranked keywords, top pages, competitors, backlink profile, new and lost links.
- Rank tracking: scheduled checks per domain, location, language and device.
- Site audit: crawls up to 10,000 pages, technical SEO issues, Lighthouse scores.
- AI search: brand mentions and cited sources in ChatGPT, Claude, Gemini, Perplexity and Google AI Overviews, share of voice, citation gaps.
- Local SEO, Search Console and GA4 through your own OAuth client.
- An MCP server with 29 tools, a REST API, API keys and a CLI.
- Self-hosting with Docker: `ghcr.io/shipper-dot-now/conqueror-seo:0.1.0` for amd64 and arm64.

[0.2.0]: https://github.com/Shipper-dot-now/conqueror-seo/releases/tag/v0.2.0
[0.1.0]: https://github.com/Shipper-dot-now/conqueror-seo/releases/tag/v0.1.0
