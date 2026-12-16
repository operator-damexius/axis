# Axis for Pivot Protocol

Axis is a private member portal for Pivot Protocol, built with the Next.js App
Router, TypeScript, Tailwind CSS, Neon Managed Auth, Drizzle, and Neon Postgres.

## Local setup

1. Use Node.js 22.20 or newer and install dependencies with `npm install`.
2. Link a development branch, not production, for local work:

   ```sh
   neon checkout dev --create
   neon deploy
   ```

   Neon writes the branch's database and Auth URLs to `.env.local`.
3. Generate a 32-byte `NEON_AUTH_COOKIE_SECRET` and add it to `.env.local`.
   Keep it out of source control. The Neon CLI does not generate this app-side
   cookie secret.
4. Set `INITIAL_OWNER_EMAIL` to the exact email address that should receive
   owner access when its profile is first created. That account must verify
   its email before its profile can be created. Other new accounts receive
   the member role. This is a server-only setting.
5. Apply the app schema to a new branch with:

   ```sh
   npm run db:migrate
   ```

6. Start the app:

   ```sh
   npm run dev
   ```

Email/password and Google sign-in use Neon Managed Auth. Members can view their
own assignments but cannot mutate them.
Axis profiles are bound to the Managed Auth user ID, not an email address.
If a legacy profile has a different ID, an administrator must review and
migrate that account explicitly; matching email alone does not grant access.

## Axis calendar

Members have read-only calendars and can see their assigned tasks. Admins and
owners can manage assignments and create, edit, and delete their own private
personal events. Event times are entered and displayed in UTC. Axis does not sync
with Google Calendar; Google sign-in remains available through Managed Auth.
Existing events already copied to Google Calendar are not modified or deleted.
Legacy Calendar tokens and connection fields are not removed automatically;
members can revoke the former Calendar grant in their Google account settings.

## Chat schema development

The chat migration defines storage for direct and group conversations,
membership, messages, read cursors, typing state, and presence. It does not
implement chat or authorize access by itself; server-side membership checks
are required for all reads and writes before exposing this data.

The server-only chat service checks the current session on every operation,
rejects actions from a page loaded under a different account, and enforces
conversation membership. A work-in-progress portal preview is disabled unless
`CHAT_ENABLED=true`; it requires the chat migration on the database it uses.
The preview displays only the latest 50 messages. Optional live updates cover
the selected conversation; the conversation list still requires refresh.
Members can edit or permanently delete their own messages while they remain
conversation members; deletion removes the message for everyone. Backups and
database retention may retain older copies until their retention window expires.
Either participant may permanently delete a direct conversation for both people;
group deletion remains restricted to its creator. Direct-message blocks prevent
both parties from starting or sending direct chats, but do not affect shared
groups. Members may unblock from the conversation list. Reports contain the
reporter, reported member, and submitted reason (not message history), and the
latest 100 are visible to admins and owners in the command center.
Notifications and muting, presence, read receipts, unread indicators, and history pagination remain
unimplemented. Do not enable this preview against production.

Set `CHAT_REALTIME_ENABLED=true`, `NEON_REALTIME_URL`, and the server-only
`NEON_REALTIME_SECRET` for live messages on a Realtime-enabled test branch.
Use `neon env pull --branch axis-chat-migration-check --service realtime
--file .env.chat-realtime.local` to fetch the branch settings to a git-ignored
file, then supply those values to the development process without printing
the secret. If disabled, the preview falls back to manual refresh.
Enabling Realtime for the first time permanently enables logical replication
project-wide and restarts all project computes, including production.

For a temporary local preview, stop only your own running Axis dev server, then
in PowerShell use the previously migrated isolated test branch:

```powershell
$testDb = neon.cmd connection-string axis-chat-migration-check
if ($LASTEXITCODE -ne 0 -or [string]::IsNullOrWhiteSpace($testDb)) { throw "Test branch unavailable" }
$env:DATABASE_URL = $testDb.Trim()
$env:CHAT_ENABLED = "true"
npm.cmd run dev
```

Sign in at `http://localhost:3000/portal/messages`. Use a second account in a
separate browser session; refresh to see new messages when live updates are
disabled. This branch is a
temporary copy of production data and expires on 2026-12-17 at 14:03 UTC;
preview chat messages are not production messages. These environment changes
apply only to that PowerShell session. Close it when finished.

To run the chat integration tests, apply the migrations to an isolated test
branch, set `TEST_CHAT_DATABASE_URL` to that branch's direct connection string,
and run `npm run test:chat-schema`. Tests roll back or remove their own
generated fixtures. Never use the production connection for these tests.
The `test:chat-realtime` integration test additionally requires
`TEST_CHAT_REALTIME_URL` and `TEST_CHAT_REALTIME_SECRET` from that isolated
branch. It creates and removes its own test users and conversations.

## Neon Object Storage

The `uploads` bucket is private by default and is declared in `neon.ts`. Run
`neon deploy` for the linked branch to provision it and pull its branch-scoped
`AWS_*` credentials into `.env.local`. Keep those credentials server-side and
out of source control. Development branches get their own bucket state and
credentials when deployed.

Use the Files SDK Neon adapter from server-side code:

```ts
import "server-only";
import { Files } from "files-sdk";
import { neon } from "files-sdk/neon";

export const uploads = new Files({ adapter: neon({ bucket: "uploads" }) });
```

Upload with a generated object key, then store that key (not the file bytes) in
Postgres. Use `uploads.download(key)` for private reads.

## Neon Function API

The `axisapi` Neon Function exposes authenticated portal endpoints:

- `GET /v1/me` — the caller's Axis profile.
- `GET /v1/assignments?limit=50` — only the caller's assignments (maximum 100).
- `GET /v1/perks` — active perks visible to the caller's role.
- `GET /v1/threads?limit=30` and `POST /v1/threads` — read and create forum threads.
- `GET /v1/threads/{threadId}/replies?limit=50` and `POST /v1/threads/{threadId}/replies` — read and add replies.

Send a short-lived Neon Managed Auth JWT in `Authorization: Bearer <token>`.
In this app, obtain it with `authClient.token()` and use `data.token`. Writes
derive the author from that verified token and sanitize discussion content;
the JWT subject must match the Axis profile ID. Assignment and role-management
writes are not exposed. Redeploy `axisapi` after changing its implementation.

For browser clients, set `API_ALLOWED_ORIGINS` to a comma-separated list of
exact origins (for example `https://portal.example.com,http://localhost:3000`)
in `.env.local`, then apply with `neon deploy --env .env.local`. Without an
allowed browser origin, server-to-server callers can still use the API, but
cross-origin browser requests are rejected. Get the branch-specific base URL
with `neon functions get axisapi`. The native Function URL is public, so
authenticated requests can still reach it directly; use edge rate limiting
before exposing it to high-volume public traffic.

## Deploy to Cloudflare

Dynamic Next.js server rendering, Better Auth, and Server Actions require a
Worker runtime; static Cloudflare Pages export cannot run those features. This
project uses the OpenNext Cloudflare adapter and `nodejs_compat`.

Add these values as Cloudflare Worker secrets or variables before deploying:

- `DATABASE_URL`
- `NEON_AUTH_BASE_URL`
- `NEON_AUTH_COOKIE_SECRET`
- `INITIAL_OWNER_EMAIL`

Wrangler preserves dashboard-managed variables on deployment (`keep_vars`).
Source map uploads are disabled to avoid Cloudflare's size limit, so production
stack traces will not be mapped to source files.

Add the production app origin to the Neon Auth trusted domains for the
production branch. Configure Google as an OAuth provider in Neon Auth if
Google sign-in is enabled. Then run:

```sh
npm run preview
npm run deploy
```

The `axis-dev` database connection is local development configuration only.
Use a separately reviewed production connection for a production deployment.

## Checks

```sh
npm run lint
npm test
npm run build
```
