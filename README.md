# CDS Connect

An opportunity portal for IIT Gandhinagar students. Institute Google sign-in opens a minimal workspace for finding relevant opportunities.

## Features

- Search opportunities by role or company.
- Filter by academic eligibility and domain.
- Save openings to your account.
- Open the original application source.
- Manage opportunities through a CDS publishing workspace.

The portal has no application tracker or introductory banner. Student submissions are not included.

## Run locally

Use Node.js 24 or newer.

```bash
npm ci
cp .env.example .env
npm run dev
```

The login page is available at `http://localhost:4173`. Google sign-in remains unavailable until its client ID and the session key are configured.

For a local design review with fictional openings:

```bash
CDS_LOCAL_PREVIEW=1 npm run dev
```

That option exists only in the local development adapter. It is excluded from the production Worker.

## Google sign-in

Create a Google OAuth client with application type **Web application**. Add the final website origin under **Authorized JavaScript origins**. This integration uses a JavaScript callback, so it does not need a redirect URI or OAuth client secret.

| Environment variable | Purpose |
| --- | --- |
| `GOOGLE_CLIENT_ID` | Google OAuth web client ID. |
| `SESSION_SIGNING_KEY` | Random server secret with at least 32 characters. |
| `CDS_ADMIN_EMAILS` | Institute accounts allowed to publish opportunities, separated by commas. |

Google token signatures are checked on the server. The verified Workspace domain must be `iitgn.ac.in`. Protected APIs require a valid session. CDS permissions are checked separately for every publishing action.

## Build and verify

```bash
npm test
```

This builds the Worker and runs the access-control checks. The checks cover anonymous access and invalid sessions. They also verify CDS permissions and separation between users’ saved data.

## Hosting

The code builds as a Cloudflare Worker. D1 stores opportunity records and user profiles. The database starts empty.

Copy `wrangler.example.jsonc` to `wrangler.jsonc` and configure your D1 database ID before deployment. The database migrations are in `drizzle/`. Set the environment variables on your host and keep the session key secret.

GitHub stores the source. The authentication backend requires server hosting, so this version is not a static GitHub Pages app.

## Layout

| Path | Contents |
| --- | --- |
| `frontend/` | Sign-in page and portal interface. |
| `worker/` | Authentication and API routes. |
| `drizzle/` | Database migrations. |
| `scripts/` | Build and local development tools. |
| `tests/` | Access-control checks. |
