# Docker Self-Hosting

Run Conqueror locally with Docker.

In Docker mode, Conqueror uses `AUTH_MODE=local_noauth` (no auth checks, local admin user `admin@localhost`). Only expose it behind your own auth-protected reverse proxy, tunnel, or private network.

By default `compose.yaml` builds the image from this repository. To use a published image instead, set `CONQUEROR_IMAGE` (see below).

## Prerequisites

- Docker Desktop (or Docker Engine + Docker Compose)
- A DataForSEO API key (see [`DATAFORSEO_API_KEY.md`](./DATAFORSEO_API_KEY.md))

## Quickstart

```bash
cp .env.example .env
docker compose up -d
```

Set `DATAFORSEO_API_KEY` in `.env`, then open `http://localhost:<PORT>` (default `3001`).

Docker Compose passes `.env` values into the container, and `compose.yaml` enables `CLOUDFLARE_INCLUDE_PROCESS_ENV=true` so the Cloudflare Vite runtime can read them as Worker bindings during local self-hosting.

Optional env values:

- `PORT` (defaults to `3001`)
- `ALLOWED_HOST` (single reverse-proxy hostname to allow in Vite preview)
- `AUTH_MODE=local_noauth` (already set in compose)
- `CONQUEROR_IMAGE` (defaults to a locally built `conqueror-seo:local`)

If you are putting Docker behind a reverse proxy or a temporary tunnel, remember that Docker self-hosting runs with app auth disabled. Only expose it behind your own auth-protected reverse proxy, tunnel, or private network, and add the public hostname before restarting:

```bash
ALLOWED_HOST=yourdomain.com docker compose up -d
```

You can also persist it in `.env`.

## Telemetry

None. The open-source build sends no usage data anywhere. Outbound requests are limited to:

- DataForSEO, with the key you configure.
- Google Search Console and Analytics, only if you connect them.
- The sites you audit.
- Ahrefs' free, keyless Domain Rating lookup, when you open the Backlinks table. Results are cached for a day.
- Google Fonts, loaded by your browser for the app's typefaces.

## Use a published image

If a published image is available, set `CONQUEROR_IMAGE` in `.env` and start without building:

```bash
CONQUEROR_IMAGE=ghcr.io/shipper-dot-now/conqueror-seo:latest
docker compose up -d --no-build
```

## Rebuild after code changes

```bash
docker compose up -d --build
```

## Common commands

- Restart service after env changes:

```bash
docker compose up -d conqueror
```

- Update to the latest code and restart:

```bash
git pull && docker compose up -d --build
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

Check that `AUTH_MODE=local_noauth`, and that `DATAFORSEO_API_KEY` is the base64
encoded value of your DataForSEO email and API password in this format:
`email:password`.

If you changed `.env`, recreate the container so Compose reapplies it:

```bash
docker compose up -d --force-recreate conqueror
```

## Credits

The self-hosting setup is built on [OpenSEO](https://github.com/every-app/open-seo) (MIT). See [NOTICE](../NOTICE).
