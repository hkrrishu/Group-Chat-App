# NexChat Fusion

NexChat is a dark, browser-based workspace for direct messages and groups. Find a person by handle, start a conversation, send a photo with a caption, or ask Gemini to help phrase a draft. The public demo runs entirely in the landing page. Signing up creates an empty inbox.

![NexChat landing page with the interactive sample conversation](docs/home-1280.png)

[Registration](docs/signup-1440.png) · [Tablet workspace](docs/empty-768.png) · [Mobile conversation](docs/conversation-390.png) · [Group details](docs/group-390.png)

These are screenshots from Chrome. The authenticated examples use synthetic accounts created in a disposable database. The purple image in the mobile thread is a test upload.

## What you can do

- Sign in with an email, username or phone number. Prefix a numeric username with `@` to distinguish it from a phone number.
- Find people by a public display name or handle. Exact email and phone matching each require the person's opt-in. Search returns at most 20 results and excludes the searcher. Enter at least two characters.
- Change your name, username, status, bio and profile photo. Control online visibility, new direct chats, alerts, sounds and desktop notification permission. Review active sessions, change passwords and log out on one or all devices.
- Pin, mute, archive and search conversations. Open the details drawer to search older messages or browse files. Press Enter to send, Shift+Enter for a line break. Drop one attachment onto a conversation or use the paperclip.
- Use the message menu for replies, reactions, copying, editing or deleting your own content. A failed send stays in that conversation with Retry and Dismiss.
- Create groups with a member picker. Owners can change the name, description and image, add or remove members, transfer ownership or close the group. Current members see the full history, including earlier posts. Leaving or removal ends access to the room and to new download links. Deleting a group closes it for everyone and retains its history.
- Open the sparkles menu to ask NexChat Intelligence for continuations, suggested replies, a rewrite or a summary. Accepted drafts remain editable and can be undone.

## Run locally

Use a current Node.js release with native fetch, watch mode and support for the locked packages. The checks for this revision ran with Node 26.7.0, MySQL Community 8.0.46 and Chrome on macOS. MySQL must support InnoDB, JSON and utf8mb4. There is no frontend build step.

1. From the repository root, install the locked dependencies. Keep the existing `backend/.env` if present.

   ```sh
   cd backend
   npm ci
   cp -n .env.example .env
   ```

2. For a new installation, create a database and a dedicated MySQL account. For example, in a MySQL client with schema privileges run the following.

   ```sql
   CREATE DATABASE nexchat CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
   ```

   Set the database connection fields in `.env`. For an existing installation, follow the backup and migration procedure below before starting the new server.

3. Run the explicit schema migration, then start Express.

   ```sh
   npm run migrate
   npm start
   ```

4. Open [localhost on port 3000](http://localhost:3000) or the exact value of `APP_ORIGIN`. Use `npm run dev` for Node watch mode. Express serves the frontend, local fonts, icons, REST and Socket.IO from one origin. A static live server alone cannot run the app.

## Configuration

See [the environment template](backend/.env.example). Keep the real file out of source control.

| Setting | Meaning |
| --- | --- |
| `NODE_ENV`, `PORT` | Development defaults to port 3000. Set `NODE_ENV=production` behind TLS. |
| `APP_ORIGIN` | Exact browser origin without a trailing slash. Required with HTTPS in production. Development defaults to the localhost origin on `PORT`. |
| `TRUST_PROXY_HOPS` | Number of trusted reverse proxies. Default 0. Set only for a controlled proxy path. |
| `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Application database and credentials. Use migrations with create, alter and index privileges. The running service needs read and write access. |
| `DB_HOST`, `DB_PORT`, `DB_SOCKET`, `DB_TLS` | MySQL host and port, default 3306, or a Unix socket. Use `DB_TLS=true` for a verified TLS connection to a remote server. |
| `AWS_REGION`, `AWS_BUCKET_NAME` | Set both for S3. Use the original bucket for imported media. |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN` | Optional SDK environment credentials. Prefer an instance or task role. Use one credential source. |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Optional backend API key and a model available to that Google account. The code defaults to `gemini-2.5-flash`. Check the model supports JSON schema responses before rollout. |
| `MYSQLD_BIN`, `CHROME_BIN` | Optional executable paths for test runs only. |

The server no longer uses `JWT_SECRET`. Existing browser JWTs require a new sign-in. Password hashes and account IDs carry over.

## Migrate an existing database

Use a maintenance window. Stop every old writer including its archive job. Keep a protected database backup, the previous application revision and a restorable copy or version history of the S3 objects. Validate a restored copy before the cutover. MySQL DDL can commit independently of data changes.

From `backend/` on macOS, replace the example connection names below. The dump prompts for a password without putting it in shell history. Choose a new backup path outside this repository.

```sh
umask 077
/usr/local/mysql/bin/mysqldump --host=127.0.0.1 --user=YOUR_BACKUP_USER --password --single-transaction --no-tablespaces --result-file=../../nexchat-before-fusion.sql YOUR_DATABASE
```

Check the dump completed, then restore to a **separate empty rehearsal database**. Point the migration at that copy first.

```sh
/usr/local/mysql/bin/mysql --host=127.0.0.1 --user=YOUR_MIGRATION_USER --password YOUR_REHEARSAL_DATABASE < ../../nexchat-before-fusion.sql
DB_NAME=YOUR_REHEARSAL_DATABASE npm run migrate
```

Review the report and compare counts. For the original schema, the number of rows in `messages` plus `ArchivedChats` should equal `imported` plus `duplicates` plus the sum of the unresolved counts. Compare account IDs, group membership and sample media keys. Resolve discrepancies on the rehearsal copy before proceeding.

- [Migration 001](backend/migrations/001-fusion.js) takes a MySQL advisory lock, adds missing user fields and builds the new tables. It keeps the original message, archive, group and membership tables. The copy and version marker share one transaction. On interruption, schema additions can remain. Correct the reported issue and rerun. A completed version returns `alreadyApplied`.
- An existing person signs in with their original credentials and chooses a username in Settings. New registrations require 3–24 ASCII letters, digits, periods or underscores. The server lowercases handles, rejects reserved names and relies on a unique index. Nullable usernames allow onboarding and account deletion. Normalized contact collisions stop the import for manual resolution.
- Old direct rooms are recognized only when the sorted email pair resolves uniquely and the sender belongs to that pair. Existing groups retain `group-<id>`. Active and archived rows are merged by time and original ID in batches. Identical overlapping copies become one post. Each imported post has a new ordered ID and a client key containing the source table and original ID.
- Ambiguous, unmapped, former broadcast and inconsistent records stay in the original tables. The report keys are the first 16 hex characters of SHA-256 of the old room identifier. In a private SQL client use `LEFT(SHA2(roomId,256),16)` to correlate the affected rows. Verify ownership before mapping anything. A completed migration will not silently reimport late fixes. Use a fresh rehearsal copy or a separately reviewed corrective migration.
- Historical messages start below an unread baseline. That baseline does not count as a delivery or read acknowledgement.

Once satisfied, verify `DB_NAME` points to the intended backed-up database. Keep the old server stopped, then run `npm run migrate` and `npm start`. No startup schema synchronization or destructive down migration runs. To roll back, stop writes and restore the backup to a separate schema with the previous app revision. Reconcile any new posts, account changes and uploads before switching traffic. The old program cannot see Fusion writes.

## Architecture and state

```mermaid
flowchart LR
  UI[HTML, CSS and ES modules] -->|HTTPS| HTTP[Express routes]
  UI <-->|WebSocket| RT[Socket.IO]
  RT --> Auth[Session and conversation access]
  HTTP --> Auth
  Auth --> Services[People, rooms and messages]
  Services -->|Sequelize| DB[(MySQL)]
  HTTP -->|Authorized files| S3[Private S3]
  HTTP -->|Explicit writing action| AI[Google Gemini]
```

The server is one Node process. [app.js](backend/app.js) creates the HTTP server, policy middleware and Socket.IO. Routes call controllers. The [room](backend/services/rooms.js) and [message](backend/services/messages.js) services share access checks and transactional writes across HTTP, sockets and uploads. The browser shares [request and UI helpers](frontend/shared.js) and separates [the coordinator](frontend/chat/chat.js) from the timeline, socket lifecycle, composer, discovery, details and writing tools.

| Table | Purpose and constraints |
| --- | --- |
| `users` | Original numeric IDs, bcrypt hashes, normalized unique contacts, unique username, profile, visibility and preferences |
| `sessions` | SHA-256 digest of a random token, user, browser string and indexed expiration |
| `rooms` | Primary key `dm-<smaller ID>-<larger ID>` or `group-<UUID>` for new groups, owner, metadata and latest post pointer |
| `participants` | Foreign keys and unique room/user pair, inbox preferences, unread baseline, delivered and read cursors |
| `posts` | Foreign keys to room and author, message, private media metadata, reply pointer, reactions, revision and deletion state. Unique sender/client ID and indexes for room/ID, date and unread queries |
| `cleanups`, `migrations` | Staged or retired object keys and applied schema versions |

History uses a single indexed table. This removes the copy/delete race of the old nightly cron job and the need to combine two full histories on each read. Per-user archive is an inbox preference. The trade-off is continued growth of `posts`. Measure storage and introduce a retention policy or partitioning when needed.

Sends use a browser UUID and an explicit room ID. Room locks serialize membership changes and writes. A successful acknowledgement follows commit. An uncertain retry with the same sender and client ID returns the saved post. A dropped event can be recovered from history. This is practical deduplication, without an exactly-once guarantee. Client drafts, pending messages and files live in memory across conversation switches. Reloading the page discards unsent content.

Direct chat receipts are cumulative. Sent means persisted. Delivered means a recipient client acknowledged the inbox update. Read means its focused, visible thread reached the bottom and acknowledged the cursor. A receipt describes the client state and cannot prove someone understood a message. Groups maintain per-member unread counts and show only sent status. Typing expires locally. Presence tracks authenticated sockets per account and the last disconnect, subject to visibility preferences. An abrupt server failure can leave the previous last-seen timestamp stale.

## HTTP and Socket.IO reference

All writes require the exact `Origin` and `X-NexChat: 1`. Authenticated calls use the session cookie. The UI sends `X-Account` to detect an account switch in another tab. JSON failures return a safe `message`. The main routes are below.

| Method and route | Use |
| --- | --- |
| `GET /health` | Database connectivity |
| `POST /user/signup`, `POST /user/login` | Register with name, username, email, phone, password. Log in with identifier and password |
| `GET /user/username-available?username=`, `GET /user/session` | Public availability and current sign-in status |
| `GET /user/find?q=` | Authenticated search by name, handle or discoverable contact |
| `GET /user/me`, `PATCH /user/me` | Read own profile and capabilities, save profile and settings |
| `GET /user/sessions`, `POST /user/logout` | Recent active sessions, sign out current session or set `all` to true |
| `POST /user/password`, `DELETE /user/me` | Verify `currentPassword`, supply `password` and `confirm` for a change or `confirm=DELETE` for deletion |
| `POST /message/direct`, `GET /message/conversations?offset=0` | Open by `userId`, list 100 conversations per page |
| `GET /message/get?roomId=` | Up to 40 posts, optional `before` or `after` ID cursor, `search` text or `media=1` |
| `GET /message/:room/details`, `PATCH /message/:room/preferences` | Conversation info, update a boolean preference with `key` and `value` |
| `POST /message/send`, `PATCH /message/:room/:id` | Send with `roomId`, `clientId`, `message` and optional `replyId`. Change with `action` of edit, react or delete |
| `POST /group/create`, `PATCH /group/:room` | Create with `name` and selected member IDs in `members`. Perform update, add, remove, transfer, leave or delete |
| `POST /media/upload`, `GET /media/:room/:id` | Multipart `file` plus send fields, request a new signed download URL |
| `POST` or `DELETE /media/avatar`, `POST` or `DELETE /media/avatar/:room` | Account or group photo |
| `GET /media/avatar/user/:id`, `GET /media/avatar/group/:room` | Short-lived photo URL for an authenticated user, or for a current group member |
| `POST /ai/assist` | `roomId`, `action`, `tone` and draft for continuation or rewrite |

The socket handshake uses the HttpOnly cookie and the expected account ID. Only the server subscribes connections to personal and session channels. Incoming `send`, `typing` and `receipt` events include the intended room and receive acknowledgement callbacks. Outgoing `post` and `changed` carry stored messages. `refresh` invalidates inbox/profile data, `presence` tracks connected peers, `typing` carries transient activity and `receipt` synchronizes cursors. The former client-controlled join and global broadcast events are retired. Deploy frontend and server together.

## Privacy and security

- Passwords use bcrypt cost 12 for new hashes. New passwords require 8 characters and at most 72 UTF-8 bytes. Sessions use 256-bit random secrets, seven-day expiry, HttpOnly and SameSite=Lax. HTTPS uses a Secure host-only cookie. Password changes and global logout revoke all sessions and disconnect the user's sockets. New sign-in replaces the previous session in the same browser.
- Helmet, same-origin requests, an explicit write header, body limits, rate limits, session checks and participant checks apply at the server. User content is rendered as text. Messages are readable by the server. NexChat does not provide end-to-end encryption.
- Email and phone are read-only in Settings. There is no configured email delivery or recovery service. Account deletion requires the current password and confirmation. Transfer or delete owned groups first. The operation anonymizes the live user record, revokes sessions, removes membership and retains posts and attachments. Backups and legacy tables require their own retention policy.
- Enable S3 Block Public Access and bucket-owner-enforced ownership. Grant the application only the required object read, write and delete permissions. New keys are random under `fusion/`. Preserve access to legacy keys. Attachments allow JPEG, PNG, GIF, WebP, MP4, WebM, QuickTime, PDF, ZIP and UTF-8 text. The cap is 20 MiB, with 1 MiB for plain text. Profile and group photos accept images up to 4 MiB and are center cropped and reencoded to WebP. Uploads use temporary disk files and content checks. This is not malware scanning.
- Authorized URLs expire after five minutes. A previously issued URL can remain usable until expiry. Reload the preview or click the file again for a new link. Failed writes attempt immediate cleanup. Every 15 minutes the server sweeps expired sessions and up to 50 unclaimed or retired keys older than one hour. Keep the object store private, provision temporary disk space and monitor cleanup failures. Cancelling an upload stops the local request. The server may already have committed the message.
- The app sends text to Google Gemini only after an explicit writing action. A rewrite uses the draft alone. A continuation adds up to four recent texts. Replies use the latest incoming text when it is the most recent text. A summary uses up to 16 texts. Each context entry is capped at 350 characters and drafts at 1,200. Sender roles replace internal IDs. No media bytes or signed URLs are included as metadata. User-written text may itself contain sensitive details. Review generated suggestions for accuracy.
- AI calls have a deadline, a JSON response schema, a token cap, limits of eight attempts per user per minute and 80 per user per 24-hour window, and 80 per process per minute. Provider failure leaves normal chat usable. Apply a provider budget as well. Process counters reset on restart.

## Verification

Run from `backend/`. The test runner starts MySQL with a private temporary data directory and networking disabled. It checks the Unix socket, data directory, server networking flag and randomized schema name before creating test records. It never reads `backend/.env` for app credentials. Use an ordinary non-root OS account, a free loopback port 39817 and a MySQL 8 server executable. On macOS the runner checks `/usr/local/mysql/bin/mysqld` and installed Google Chrome. Set `MYSQLD_BIN` or `CHROME_BIN` if needed. If no system Chrome is available install the Playwright browser with `npx playwright install chromium`.

```sh
npm test
npm run test:browser
npm run lint
npm audit
git diff --check
```

Run the two suites sequentially. `npm test` runs Node's test runner against real Express, MySQL and Socket.IO with synthetic legacy rows. `npm run test:browser` drives two isolated Chrome contexts, exercises offline retry, checks navigation, permissions and responsive layouts, and writes captures to `backend/test/screenshots/`. S3 and Gemini are injected test adapters. The suite does not verify provider credentials, bucket policies, model availability, production TLS or push delivery. Browser alerts require an open workspace and explicit permission. Notifications can repeat across devices. The tests use emulated viewport sizes, not physical phones.

## Deployment and scaling

Serve HTTPS on one public origin. Forward the original host and protocol, support WebSocket upgrades at `/socket.io/`, and allow enough body size for 20 MiB plus multipart overhead. Restrict direct network access to Node behind the proxy. Set the proxy hop count for your topology. Configure verified MySQL TLS when remote. Keep secrets server-side. Deploy with `npm ci --omit=dev`, run migrations once before traffic, start with `npm start` and probe `/health`. SIGINT and SIGTERM stop maintenance, close sockets and HTTP, and release the Sequelize pool.

Run one application process today. HTTP sessions and chat state live in MySQL. Presence, socket fanout and rate limits are local. Multiple replicas need a Socket.IO adapter such as Redis, distributed connection counts with expiry, shared limit counters and a coordinated cleanup worker. The application uses WebSocket transport. If polling is enabled later, plan for sticky sessions. The current pool allows ten connections per process.

The UI fetches bounded pages to assemble a full sidebar. Substring discovery and message searches can scan many rows despite the exact-match and room indexes. The import streams messages in batches of 300 and keeps an account map in memory for legacy resolution. It uses one data transaction, so rehearse the runtime, available disk and undo log capacity on a realistic copy before a large migration.

### Dependencies and design choices

The browser uses HTML, CSS, ES modules, canvas, native dialogs, Intersection Observer and the Web Animations API. Local Inter, Manrope and Lucide assets avoid remote font and icon requests. Express 5, Sequelize 6, mysql2, Socket.IO 4, bcrypt, dotenv, Multer, the AWS SDK v3 and Google Gen AI remain. Helmet supplies response policies. `file-type` checks signatures and Sharp decodes images. Playwright, socket.io-client, ESLint, globals and Prettier support verification and maintenance. A scoped Sequelize override selects `uuid` 11.1.1 or a compatible patch for the audited dependency. Node watch mode replaces nodemon. Same-origin routing, database sessions and unified history replace the standalone CORS, JWT and cron dependencies.
