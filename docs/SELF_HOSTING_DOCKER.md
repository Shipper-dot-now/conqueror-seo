# Docker Self-Hosting

Run Conqueror locally with Docker.

In Docker mode, Conqueror uses `AUTH_MODE=local_noauth` (no auth checks, local admin user `admin@localhost`). Only expose it behind your own auth-protected reverse proxy, tunnel, or private network.

`compose.yaml` pulls a prebuilt image, `ghcr.io/shipper-dot-now/conqueror-seo`, for linux/amd64 and linux/arm64. The image holds the compiled app, so a start or restart takes seconds and never rebuilds anything. You can also [build it from source](#build-from-source).

## Prerequisites

- Docker Desktop (or Docker Engine + Docker Compose)
- A DataForSEO API key (see [`DATAFORSEO_API_KEY.md`](./DATAFORSEO_API_KEY.md))

## Quickstart

```bash
cp .env.example .env
docker compose up -d
```

Set `DATAFORSEO_API_KEY` in `.env`, then open `http://localhost:<PORT>` (default `3001`).

Docker Compose passes `.env` values into the container, and the image sets `CLOUDFLARE_INCLUDE_PROCESS_ENV=true` so the local Workers runtime reads them as Worker bindings at request time. Every value below is read at runtime: after changing `.env`, run `docker compose up -d` and the container restarts in a few seconds.

Optional env values:

- `PORT` (defaults to `3001`)
- `AUTH_MODE` (defaults to `local_noauth`; `cloudflare_access` also works with this image, together with `TEAM_DOMAIN` and `POLICY_AUD`)
- `CONQUEROR_IMAGE` (defaults to `ghcr.io/shipper-dot-now/conqueror-seo:latest`)

If you are putting Docker behind a reverse proxy or a temporary tunnel, remember that Docker self-hosting runs with app auth disabled. Only expose it behind your own auth-protected reverse proxy, tunnel, or private network. No host allowlist is needed: the app reads the public hostname from the request (and from `X-Forwarded-Host` and `X-Forwarded-Proto` when your proxy sends them).

## Telemetry

None. The open-source build sends no usage data anywhere. Outbound requests are limited to:

- DataForSEO, with the key you configure.
- Google Search Console and Analytics, only if you connect them.
- The sites you audit.
- Ahrefs' free, keyless Domain Rating lookup, when you open the Backlinks table. Results are cached for a day.
- Google Fonts, loaded by your browser for the app's typefaces.

## Image tags

- `latest`: the newest build of `main`.
- `0.1.0`, `0.1`: releases, from git tags such as `v0.1.0`. Pin one in `.env` to upgrade on your own schedule, for example `CONQUEROR_IMAGE=ghcr.io/shipper-dot-now/conqueror-seo:0.1.0`.
- `sha-<commit>`: every published build.

## Upgrading from a source build

Earlier versions of `compose.yaml` built the image on your machine and compiled the app on every start. The prebuilt image uses the same `conqueror_data` volume and storage layout, so your projects, settings and API keys carry over: pull the latest code, then run `docker compose up -d`.

## Build from source

The image is built by [`Dockerfile.selfhost`](../Dockerfile.selfhost), the same file CI publishes from. To run your own build, uncomment the `build` block in `compose.yaml`, set `CONQUEROR_IMAGE=conqueror-seo:local` in `.env` so a pull never replaces it, then:

```bash
docker compose up -d --build
```

The browser bundle is compiled once, at image build time. It only differs for `AUTH_MODE=hosted`, so the published image serves `local_noauth` and `cloudflare_access`. For `hosted`, build with `--build-arg AUTH_MODE=hosted` (and `TURNSTILE_SITE_KEY` or `BYPASS_EMAIL_VERIFICATION` as build args if you use them).

## Common commands

- Restart service after env changes:

```bash
docker compose up -d conqueror
```

- Update to the latest image and restart:

```bash
docker compose pull && docker compose up -d
```

- Stop:

```bash
docker compose down
```

- Stop and remove volumes:

```bash
docker compose down -v
```

## Troubleshooting environment variables

To confirm Docker Compose is using the expected environment variables:

```bash
docker compose config
```

Check that `AUTH_MODE` is `local_noauth` (or `cloudflare_access`), and that `DATAFORSEO_API_KEY` is the base64
encoded value of your DataForSEO email and API password in this format:
`email:password`.

If you changed `.env`, recreate the container so Compose reapplies it:

```bash
docker compose up -d --force-recreate conqueror
```

## Credits

The self-hosting setup is built on [OpenSEO](https://github.com/every-app/open-seo) (MIT). See [NOTICE](../NOTICE).
