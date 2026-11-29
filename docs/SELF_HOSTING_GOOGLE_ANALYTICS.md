# Self-hosted Google Analytics

Connecting Google Analytics 4 (GA4) lets Conqueror read what visitors did after
they landed: sessions, top landing pages, and key events, straight from your own
property.

It's **optional**: Conqueror runs fine without it, just without Analytics data.

Analytics is a **separate connection from Search Console**, because Google
consents to the Analytics scope on its own. If you have already set up Search
Console self-hosting, you can reuse the same OAuth client and the same
environment variables, you only need to add one redirect URI (step 3) and
enable one more API (step 1).

## What you'll need

- A Google account with at least Viewer access to your GA4 property.
- ~10 minutes in the [Google Cloud Console](https://console.cloud.google.com/).
- Three environment variables set on your deployment (see [step 4](#4-set-environment-variables)).

## 1) Create a Google Cloud project and enable the APIs

1. Open the [Google Cloud Console](https://console.cloud.google.com/) and create
   a project (or pick an existing one, the same one as Search Console is fine).
2. Enable **both** APIs for that project:
   - [Google Analytics Data API](https://console.cloud.google.com/apis/library/analyticsdata.googleapis.com)
     , reads the reports.
   - [Google Analytics Admin API](https://console.cloud.google.com/apis/library/analyticsadmin.googleapis.com)
     , lists which properties you can pick from.

   Both are required. With only the Data API enabled the property picker comes
   up empty.

## 2) Configure the OAuth consent screen

Under **APIs & Services → OAuth consent screen**:

- Pick **External** (unless everyone using it is in your Google Workspace org).
- Fill in the app name, support email, and developer contact email.
- While the app is in **Testing**, add the Google accounts that will connect as
  **test users**, otherwise Google blocks the sign-in with `access_denied`.

For personal or internal use you don't need to submit for verification; testing
mode is enough.

## 3) Create (or reuse) an OAuth client ID

Under **APIs & Services → Credentials**, either reuse the Web application client
you created for Search Console or create a new one.

Add an **Authorized redirect URI** that exactly matches your deployment's origin
plus `/api/ga4/oauth/callback`:

| Deployment   | Redirect URI                                               |
| ------------ | ---------------------------------------------------------- |
| Deployed     | `https://your-conqueror-domain.com/api/ga4/oauth/callback` |
| Local Docker | `http://localhost:3001/api/ga4/oauth/callback`             |

The scheme, host, and port must match exactly, with no trailing slash. This is a
**different path** from the Search Console callback, so if you are reusing one
client, that client needs both URIs listed.

Save, then copy the **Client ID** and **Client secret**.

## 4) Set environment variables

Set these three values, then restart Conqueror. They are the same variables
Search Console uses, if it is already connected, they are already set and you
can skip to step 5.

| Variable               | Value                                                                   |
| ---------------------- | ----------------------------------------------------------------------- |
| `GOOGLE_CLIENT_ID`     | Client ID from step 3.                                                  |
| `GOOGLE_CLIENT_SECRET` | Client secret from step 3.                                              |
| `BETTER_AUTH_SECRET`   | A random string of **at least 32 characters** (encrypts stored tokens). |

Generate a secret with:

```sh
openssl rand -base64 32
```

Where to set them:

- **Docker self-hosting:** `.env`
- **Cloudflare:** the Workers dashboard (as secrets)
- **Local development:** `.env.local`

## 5) Restart and connect

Restart Conqueror so it picks up the new variables. For Docker, changing `.env`
means Compose has to recreate the container to reapply it:

```bash
docker compose up -d --force-recreate conqueror
```

Then open your project's **Settings**, find the **Analytics** card, click
**Connect with Google**, authorize the Google account that has access to your
property, and pick the property to bind to your project.

## How it works

- Conqueror uses your Google client to run the OAuth flow and stores the
  resulting grant in its database, with the access and refresh tokens
  **encrypted at rest** (keyed by `BETTER_AUTH_SECRET`).
- Access tokens are minted and refreshed on demand, you only authorize once.
- The grant is read-only (`analytics.readonly`): Conqueror can never change
  anything in your GA4 property.

## What Analytics can and cannot tell you

GA4 records the **landing page** a visit arrived on, never the **search query**
that produced it, queries only exist in Search Console. So a conversion can
never be attributed to a specific query here. The useful move is to join the two
on the page URL: find the pages that convert in Analytics, then look up in
Search Console which queries those pages rank for.

**Key events** are GA4's name for conversions, and they only exist once someone
marks events as key in the GA4 admin. On a property where nobody has, a key
events report is legitimately empty rather than broken.

## Troubleshooting

**`redirect_uri_mismatch` from Google**: the redirect URI in your OAuth client
must exactly equal `<your-origin>/api/ga4/oauth/callback`. Re-check scheme
(`http` vs `https`), host, port, and that there's no trailing slash. Note this is
`/api/ga4/...`, not the Search Console `/api/gsc/...` path.

**"Google OAuth client not configured" / "not configured for Google Analytics
yet"** (in the app or via the MCP tools), one of `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`, or `BETTER_AUTH_SECRET` is missing, or the secret is
shorter than 32 characters. Set all three and restart. On Docker, recreate the
container so Compose reapplies `.env`:

```bash
docker compose up -d --force-recreate conqueror
```

**`access_denied` during sign-in**: the Google account isn't listed as a test
user on the OAuth consent screen (while the app is in Testing mode). Add it under
**OAuth consent screen → Test users**.

**Connected, but no properties to pick**: either the Admin API is not enabled
(step 1) or the Google account you authorized has no access to a GA4 property.
Check the account under **Admin → Property access management** in
[Google Analytics](https://analytics.google.com/), then reconnect.

**Reports come back empty**: confirm the date range covers days the property was
actually collecting, and remember GA4 data retention is a per-property setting
(often 2 or 14 months), so older ranges can legitimately return nothing.
