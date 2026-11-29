# Security policy

## Reporting a vulnerability

Please report security problems privately. Do not open a public issue.

1. Use GitHub's private vulnerability reporting: [open a report](https://github.com/Shipper-dot-now/conqueror-seo/security/advisories/new) from the **Security** tab of this repository.
2. If you cannot use GitHub, email **support@conquerorapp.com** with the subject line `Security`.

Include the affected version or commit, the deployment type (Docker, Cloudflare Workers, local development), the auth mode, and steps to reproduce. A proof of concept helps.

We aim to reply within 3 business days and keep you updated until the fix ships. We credit reporters in the advisory unless you ask us not to.

## Supported versions

Security fixes land on the `main` branch and in the next release. Older releases are not patched, so update to the latest `main` or release.

## Scope

In scope:

- The app in this repository: server functions, the MCP server at `/mcp`, the REST API at `/api/v1`, API keys, OAuth flows, and the `local_noauth`, `cloudflare_access` and `hosted` auth modes.
- The self-host setup in this repository (`compose.yaml`, `Dockerfile.selfhost`, `wrangler.jsonc`).
- The CLI in `cli/`.

Out of scope:

- `local_noauth` exposed to the internet without auth in front. That mode is documented as trusted, local only.
- The deliberately broken test site in `badseo/`.
- Issues in DataForSEO, Google or other third-party services.
- The hosted app at conquerorapp.com. Report those to the same address, but they are handled outside this repository.

## Safe harbor

We will not take action against good-faith research that respects user data, avoids service disruption and gives us reasonable time to fix the issue before disclosure.
