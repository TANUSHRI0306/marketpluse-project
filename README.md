# MarketPulse

GitHub repository: `marketpluse-project`.

MarketPulse is a beginner-friendly JavaScript project starter for a B2B sales and marketing intelligence platform. It has a React/Vite frontend and an Express API. The backend uses Mongoose to connect to MongoDB Atlas.

## Requirements

- Node.js LTS and npm
- Git
- Visual Studio Code (recommended)
- A MongoDB Atlas cluster and database user for database-backed development

## Install dependencies

From the project root, run these commands in the VS Code PowerShell terminal:

```powershell
npm.cmd install
npm.cmd install --prefix frontend
npm.cmd install --prefix backend
```

## Configure MongoDB Atlas

The local `backend/.env` file is ignored by Git. It contains a placeholder until you replace it with a newly rotated Atlas connection URI. The connection URI that was previously shared should be considered compromised and must not be reused.

1. In MongoDB Atlas, create or select your cluster.
2. In [Database Access](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/), create a database user with a strong, unique password and only the permissions this project needs. This is a database user, not your Atlas website login.
3. In [Network Access](https://www.mongodb.com/docs/atlas/security/ip-access-list/), add your current development IP address. Do not allow access from `0.0.0.0/0` just to make a connection work.
4. In the cluster's [Connect flow](https://www.mongodb.com/docs/atlas/driver-connection/), choose the driver connection option and copy the URI Atlas provides. Use the correct cluster and database name. If the password contains reserved URI characters, percent-encode them as required by MongoDB's connection string format.
5. Open `backend/.env` locally in VS Code and replace only the `MONGODB_URI` placeholder with the new rotated URI. Do not put the URI in frontend files, README, source code, or chat. Keep the other settings in the file.

`backend/.env.example` contains safe placeholders only. Copy it to `backend/.env` if the local file is missing, then replace the URI placeholder and `JWT_SECRET` locally. `JWT_SECRET` must be a random value at least 32 bytes long; do not use the example placeholder. Set `JWT_EXPIRES_IN` to a duration such as `1h`. Never commit `backend/.env`.

## Start the app

From the project root:

```powershell
npm.cmd run dev
```

The frontend is at <http://localhost:5173>. The API is at <http://localhost:5000>.

The frontend uses Axios services in `frontend/src/api/` to call the Express endpoints. The dashboard totals and charts and the Companies, Contacts, Leads, and Campaigns pages use API responses; the UI does not substitute sample records when requests fail. During development, the frontend defaults to `http://localhost:5000/api`.

To use a different backend URL, create `frontend/.env.local` with the API base URL (including `/api`):

```text
VITE_API_BASE_URL=http://localhost:5000/api
```

Restart the Vite development server after changing this value. Only the public API base URL belongs in a `VITE_` variable. Never put MongoDB credentials or other secrets in frontend environment files; Vite variables are included in browser code.

The dashboard requests full workspace totals and MongoDB-aggregated lead, campaign, and audit summaries from the authenticated analytics API. If the backend is offline or MongoDB is disconnected, it shows an error and retry state instead of placeholder values. A connected database returning no records is called out as an empty workspace.

The backend loads `backend/.env` and attempts one MongoDB connection at startup. With a missing or placeholder URI, it skips the connection and stays available so its health endpoint can report the problem. If Atlas cannot be reached, the API also stays available in a degraded state; database-dependent routes should not be used until the connection succeeds. Production startup also requires a valid `JWT_SECRET` and explicit HTTPS `CORS_ORIGINS` values.

Check backend and database status at <http://localhost:5000/api/health>. HTTP 200 means the API and database are connected. HTTP 503 means the API is running but MongoDB is not connected. The response never includes the connection URI or credentials.

## Useful commands

Production builds require a valid HTTPS `VITE_API_BASE_URL` ending in `/api`; set it in the build environment even if `frontend/.env.local` contains an HTTP development URL. The build fails fast if this production setting is missing or invalid.

- `npm.cmd run dev` — start the frontend and backend together
- `npm.cmd run build` — build the frontend
- `npm.cmd run start:backend` — start only the backend
- `npm.cmd run dev --prefix backend` — start the backend directly

MongoDB connection errors are logged as safe guidance without printing the URI. For authentication failures, check the Atlas database user and URI encoding. For connection failures, check the cluster state and Atlas Network Access IP list.

## Production deployment (Render + MongoDB Atlas)

The repository includes a `render.yaml` Blueprint for a Render Node web service (API) and static site (Vite frontend). The static site rewrites client routes to `index.html`; the API health check is `/api/health`. Render provides HTTPS for its service domains and redirects HTTP traffic to HTTPS. The frontend sends bearer tokens in the `Authorization` header, keeps them in memory, and must use the HTTPS API URL in production. Do not put secrets in Vite variables: `VITE_*` values are embedded in public frontend assets.

1. Push this repository to a Git provider and create a Render account with access to that repository.
2. In Render, create a Blueprint from the repository. It creates an API web service and a static frontend. The Blueprint generates `JWT_SECRET` and prompts for `MONGODB_URI`, `CORS_ORIGINS`, `APP_BASE_URL`, and `VITE_API_BASE_URL` during initial setup. Enter the production Atlas URI only in the API's `MONGODB_URI` secret field. Set `CORS_ORIGINS` and `APP_BASE_URL` on the API to the exact frontend HTTPS origin (without a trailing slash), and set `VITE_API_BASE_URL` on the frontend to the API HTTPS origin followed by `/api`. If service URLs are not assigned yet, use temporary HTTPS placeholders, finish creating both services, then replace the values in each service's Environment settings and redeploy before opening the app. Render does not prompt again for `sync: false` variables when syncing an existing Blueprint; update them in the dashboard. Never put credentials in `render.yaml`.
3. In MongoDB Atlas, use a production database user with only the required database permissions. In Network Access, allow the outbound IP ranges shown for the Render API service and region (or use dedicated outbound IPs). Do not use `0.0.0.0/0`. Render’s default outbound ranges are shared by services in the same region, so dedicated egress may be appropriate where the access policy requires a single tenant-specific IP.
4. Wait for the API and static site deployments. Confirm `https://<api-host>/api/health` returns HTTP 200 and reports `database.status: "connected"`; HTTP 503 means deployment is not ready and Atlas access/credentials or cluster availability need attention. Then open the frontend and verify sign-in and an authenticated API request.
5. For a custom domain, attach it to the static site and update the API `CORS_ORIGINS` and `APP_BASE_URL` service variables to that exact HTTPS frontend origin. Keep `VITE_API_BASE_URL` pointed at the HTTPS API URL, then redeploy the frontend. If the API custom domain changes, update the frontend variable and redeploy as well.

### Production environment variables

| Variable | Service | Purpose |
| --- | --- | --- |
| `NODE_ENV` | API | Set to `production`; enables proxy-aware client IP handling. |
| `PORT` | API | Supplied by Render; the server binds to it on `0.0.0.0`. |
| `MONGODB_URI` | API | Atlas connection string; store only in the backend service secret settings. |
| `JWT_SECRET` | API | Random secret of at least 32 bytes; generated by the Blueprint. |
| `JWT_EXPIRES_IN` | API | Access token lifetime, for example `1h` (maximum `24h`). |
| `CORS_ORIGINS` | API | Comma-separated exact HTTPS frontend origins; no wildcard, path, or trailing slash. |
| `APP_BASE_URL` | API | HTTPS frontend origin used to build password-reset links. |
| `EMAIL_PROVIDER` | API | `disabled` by default. To enable reset email, also configure `RESEND_API_KEY` and `RESET_EMAIL_FROM` as backend-only secrets/settings. |
| `VITE_API_BASE_URL` | Frontend build | Public HTTPS API base URL including `/api`; never put secrets here. |

For local deployment checks, `backend/.env.example` lists the backend variables and `frontend/.env.local` can set `VITE_API_BASE_URL`. Keep actual environment files ignored. Render Blueprints do not interpolate service URLs, so those three URL values are deliberately entered in the dashboard. The first deploy still requires Render and Atlas accounts, a provisioned cluster/user, and an allowed network path. This repository change does not deploy services or verify a live Atlas connection.

The current authentication rate limits use process memory and are suitable for a single API instance; limits reset on restart and are not coordinated across multiple instances. Use one instance for the initial deployment or plan shared rate-limit storage before horizontally scaling.

## Initial data models

The Mongoose schemas are in `backend/src/models/`: `Company`, `Contact`, `Lead`, `Campaign`, and `LeadActivity`. They define field validation, timestamps, and query indexes. Importing these model files does not open a MongoDB connection. No records are created automatically.

## REST API

All endpoints use the `/api` prefix. The four resources support these operations:

| Resource | List and create | Retrieve, update, and delete |
| --- | --- | --- |
| Companies | `/api/companies` | `/api/companies/:id` |
| Contacts | `/api/contacts` | `/api/contacts/:id` |
| Leads | `/api/leads` | `/api/leads/:id` |
| Campaigns | `/api/campaigns` | `/api/campaigns/:id` |

Authenticated global search is available at `GET /api/search?q=acme&limit=5`. It returns grouped Company, Contact, Lead, and Campaign matches, with at most 5 results per entity by default and 10 maximum. Queries are trimmed, normalized, limited to 100 characters, and searched as literal text terms. Search uses MongoDB text indexes declared on the four resource schemas; make sure those indexes are built in Atlas when automatic index creation is disabled. Text search matches indexed terms rather than arbitrary partial substrings. Selecting a result opens that record's detail page in the frontend.

### Sales intelligence analytics

`GET /api/analytics` requires a Bearer access token. Optional `from` and `to` filters use inclusive UTC calendar dates in `YYYY-MM-DD` format and may span at most 366 days. If omitted, the endpoint uses the latest 30 days. Invalid dates, reversed ranges, unsupported query parameters, and ranges over the limit return `400`; database outages return `503` and unexpected database errors use the generic API error response.

The response includes exact all-time counts for companies, contacts, leads, and campaigns. Lead status and source charts use the current status/source of leads whose `createdAt` falls in the selected range. Conversion is `leads currently marked converted ÷ all leads created in that range`; it is `null` when the denominator is zero. The application does not record lead status transition history, opportunity value, or revenue, so this is not a historical stage conversion or revenue metric. Campaign summaries show current counts by status plus the sum of entered budgets (and active campaign budgets); campaigns without a budget are counted separately, and no currency is stored. Recent activity shows up to eight safe audit event summaries in the selected range. Workspace totals and campaign summaries are current snapshots and do not change with the date filter.

The frontend has direct detail URLs at `/companies/:id`, `/contacts/:id`, `/leads/:id`, and `/campaigns/:id`. Click the record name in a list or a global search result to open it. Detail pages support editing and confirmed deletion through the same authenticated CRUD APIs. Company details also show linked contacts and leads; Contacts and Leads display populated related company/contact summaries. Open a record URL directly or refresh it to load the same record again. Invalid IDs return `400`, missing records return `404`, and API/database errors are displayed in the page.

Use `GET` on the collection URL to list records and `POST` to create one. Use `GET`, `PUT`, or `DELETE` on the URL ending in `/:id` to retrieve, update, or delete one record. `PUT` accepts one or more supported fields and validates the changed fields.

List endpoints accept `page` (default `1`) and `limit` (default `20`, maximum `100`). Responses include `data` and pagination metadata. Supported filters are company `industry` and `status`; contact `company`; lead `contact`, `company`, `status`, `source`, `minScore`, and `maxScore`; campaign `status` and `type`.

### Lead pipeline

The authenticated frontend pipeline is available at `/pipeline`; the existing lead list remains at `/leads`. The board groups leads by the existing statuses `new`, `contacted`, `qualified`, `converted`, and `lost`. Any move between these valid statuses is allowed because the project has no additional transition rules. Drag cards between columns on pointer devices, or use each card's keyboard-operable “Move lead to” select. Status updates use the existing validated `PUT /api/leads/:id` API and audit log. Concurrent status changes are rejected with `409` so a stale update cannot silently overwrite a newer status. If an update response is uncertain, the board reloads from the API.

Lead list filters include `source`, `status`, `minScore`, `maxScore`, `assignedTo`, and `unassigned`. `assignedTo` accepts a user ObjectId; `unassigned=true` includes legacy leads with no assignee as well as explicitly unassigned leads, and `unassigned=false` returns assigned leads. These assignment filters cannot be combined. Score bounds are inclusive and must be between 0 and 100, with minimum no greater than maximum. The pipeline offers assignment filters (mine, assigned, unassigned) and loads each status in pages. Status changes are logged as safe `previousStatus` and `newStatus` values in audit metadata. The project defines no stricter status transition graph.

### Lead ownership and assignment

Lead records have an optional `assignedTo` reference to a User. Existing records remain valid and are treated as unassigned; no data migration is required. All authenticated workspace members continue to view and use the shared CRM lead records, matching the existing CRM access policy. Only administrators can assign, reassign, or unassign a lead through `PATCH /api/leads/:id/assignment` with `{ "assignedTo": "<user-id>" }` or `{ "assignedTo": null }`. General lead create/update fields do not accept assignment, so it cannot be changed through ordinary CRUD requests. The API validates both IDs and rejects nonexistent users. User accounts currently have no active/disabled field, so every existing account is assignable.

Assignment changes create a `lead.assigned` audit entry containing only previous/new assignee IDs (null means unassigned) and send one generic notification to the new assignee, except when the acting administrator assigns the lead to themselves. The previous assignee and other users are not notified. Notification creation is best-effort and deduplicated; an assignment remains saved if notification delivery fails. Audit recording follows the existing security policy: a failure returns `503` after the assignment may have been saved, so refresh before retrying. The lead detail page shows the assignee and exposes controls only to administrators. The lead list and pipeline support assigned-to-me, assigned, and unassigned filters.

### Lead activity and follow-ups

The lead detail page includes a newest-first activity timeline for notes, calls, meetings, emails, and follow-ups. All signed-in users can read activities on shared leads. The authenticated user is recorded as the actor; client-supplied actor or lead IDs are rejected. An activity author or administrator can edit its description/due date, complete or reopen its follow-up, or delete it. Other users can still view the entry. Audit entries record activity type/ID and changed field names, never the activity description. Audit failure returns `503` after a write may have completed; refresh before retrying.

Follow-ups may have an optional ISO date/time due date and completion flag. Only follow-ups can have a due date or be completed. `GET /api/leads/:leadId/activities?page=1&limit=20` lists timeline entries; `POST /api/leads/:leadId/activities` accepts a body such as `{ "type": "follow-up", "description": "Call back about the proposal", "dueDate": "2026-12-18T10:00:00Z" }`. Use `PUT /api/leads/:leadId/activities/:activityId` to edit `description` and/or `dueDate`, `PATCH /api/leads/:leadId/activities/:activityId/completion` with `{ "isCompleted": true }` to complete (or `false` to reopen), and `DELETE` on the activity URL to remove an entry. Activity descriptions are plain text, trimmed, and limited to 2,000 characters.

Leads have priority `low`, `normal`, or `high`; old records without a stored value behave as `normal`. Change priority through authenticated `PATCH /api/leads/:id/priority` with `{ "priority": "high" }`. Priority changes create an audit event containing only the old and new enum values. Leads with activities cannot be deleted until those activities are deleted, to avoid leaving orphaned timeline data.

The authenticated follow-up overview is at `/follow-ups` and `GET /api/follow-ups?scope=upcoming&page=1&limit=20` (also `scope=overdue` or `all`). Optional `completed=true|false`, `from=YYYY-MM-DD`, and `to=YYYY-MM-DD` filters are available; `to` includes the full UTC calendar date. The endpoint returns only follow-ups with due dates and queries indexed fields with pagination. Follow-ups are user-managed records only: the app has no background scheduler and sends no automatic due-date reminders. Users need to open the page or lead timeline to review them.

### Backend integration tests

The backend uses Node's built-in test runner for unit tests and `mongodb-memory-server` for database-backed HTTP integration tests. Install backend dependencies with `npm.cmd install --prefix backend`, then run from the project root:

```powershell
npm.cmd test --prefix backend
npm.cmd run test:integration --prefix backend
npm.cmd run test:all --prefix backend
npm.cmd test --prefix frontend
```

`test` and `test:unit` run the isolated unit tests; `test:integration` starts the real Express app on an ephemeral localhost port and starts a temporary MongoDB process with a unique database name beginning `marketpulse_it_`. It creates and indexes that database, exercises HTTP routes with disposable records, drops only that generated test database, disconnects Mongoose, and stops the temporary server. The harness refuses an existing Mongoose connection and asserts that the MongoDB host and database name are local and test-only. It never reads `MONGODB_URI`, calls the application's Atlas connector, or drops the development database. `test:all` runs both suites.

Frontend configuration tests use Node's built-in test runner and verify that production builds reject a missing, non-HTTPS, or malformed API URL while development retains its localhost default.

The first integration run downloads the MongoDB server binary required by `mongodb-memory-server`; allow enough disk space and network access to the official MongoDB download host. Set `MONGOMS_DOWNLOAD_DIR` before running tests to choose a local binary cache. No Atlas URI or database account is required. If the binary cannot be downloaded or executed on the machine, unit tests can still run, but the integration suite fails and must not be counted as passed. The integration suite validates real MongoDB interactions locally; it does not replace a separate Atlas connectivity/deployment check. No lint or TypeScript check is configured in this JavaScript project.

### CSV import and export

Signed-in workspace users can open **CSV import / export** in the app navigation. The matching authenticated API endpoints are `GET /api/data-transfer/:entity/export`, `POST /api/data-transfer/:entity/preview`, and `POST /api/data-transfer/:entity/import`, where `:entity` is `companies`, `contacts`, `leads`, or `campaigns`. CSV imports are available to any authenticated workspace member because CRM records follow the shared workspace access policy; there are no role or ownership fields in the import schema.

Use **Download template** for the exact headers. Supported columns are:

| Entity | CSV columns | Required columns |
| --- | --- | --- |
| Companies | `name, website, domain, industry, companySize, location, description, status` | `name` |
| Contacts | `firstName, lastName, email, jobTitle, phone, companyDomain, companyName` | `firstName, lastName, email` |
| Leads | `contactEmail, companyDomain, companyName, source, status, priority, score, notes` | None; all Lead fields are optional in the existing model |
| Campaigns | `name, type, status, startDate, endDate, budget` | `name` |

For example, a company CSV can contain:

```csv
name,website,domain,industry,status
Example Company,https://example.com,example.com,Technology,prospect
```

Contact and Lead references use existing company domain or company name, and contact email, rather than MongoDB IDs. A reference must match exactly one existing record. Lead imports do not set `assignedTo`; imported leads are unassigned. Dates accept ISO calendar dates (`2026-12-14`) or timezone-qualified ISO date-times. Enum fields must use the existing model options shown by the relevant forms/API; blank optional values use model defaults where defined.

Allowed values are Company status `prospect`, `customer`, `partner`, `inactive`; Lead source `website`, `referral`, `social_media`, `email_campaign`, `event`, `advertisement`, `partner`, `outbound`, `other`; Lead status `new`, `contacted`, `qualified`, `converted`, `lost`; Lead priority `low`, `normal`, `high`; Campaign type `email`, `social_media`, `content_marketing`, `paid_search`, `display_ads`, `event`, `webinar`, `referral`, `other`; and Campaign status `draft`, `active`, `paused`, `completed`. Model defaults apply to blank optional fields (for example, Company status defaults to `prospect`, Lead status to `new`, Lead priority to `normal`, and Campaign status to `draft`). When both company reference columns are supplied, `companyDomain` is used.

Files are limited to 1 MB, 500 data rows, 24 columns, and 8,000 characters per cell. Headers must be unique and supported for the selected entity. The preview checks field/model validation, references, and duplicates against the connected database without returning raw row values. Review the row report and explicitly confirm before the import request. The server verifies that the imported file is byte-for-byte the one that was previewed.

Imports use predictable **partial success**: each ready row is inserted independently, invalid rows fail, and duplicate rows are skipped; existing records are never updated. Duplicate checks use Company domain (or name when domain is blank), Contact email, a Lead's contact/company/source combination, and Campaign name/type/start date. These are best-effort business duplicate checks because the existing schemas do not define unique constraints for all those combinations; concurrent imports can race. If an audit write fails after a row was inserted, the API stops and reports that the last row may already have been saved. Refresh records or preview again before retrying. No CSV cell contents are written to audit metadata.

Exports stream only the listed safe entity fields and support existing filters: Company `industry`/`status`, Contact `company`, Lead `contact`/`company`/`assignedTo`/`unassigned`/`source`/`status`/`minScore`/`maxScore`, and Campaign `status`/`type`. Passwords, tokens, assignee details, and MongoDB internal fields are not exported. Values beginning with spreadsheet formula characters are prefixed safely to reduce formula execution risk when opening the file in spreadsheet software.

Preview, reference resolution, duplicate checks, and imports require a live MongoDB connection. If the database is unavailable, the preview/import fails before inserting records; exports also return an unavailable response. No database records are created by setup or tests.

Example JSON request bodies (examples only; no records are created by setup):

```json
{
  "name": "Example Company",
  "domain": "example.com",
  "industry": "Technology",
  "status": "prospect"
}
```

```json
{
  "firstName": "Alex",
  "lastName": "Morgan",
  "email": "alex@example.com",
  "company": "REPLACE_WITH_COMPANY_OBJECT_ID"
}
```

```json
{
  "contact": "REPLACE_WITH_CONTACT_OBJECT_ID",
  "company": "REPLACE_WITH_COMPANY_OBJECT_ID",
  "source": "website",
  "status": "new",
  "score": 25
}
```

```json
{
  "name": "Example Campaign",
  "type": "email",
  "status": "draft",
  "budget": 500
}
```

Successful responses use `{ "success": true, "data": ... }`. Errors use `{ "success": false, "error": { "message": ... } }`. Invalid input returns `400`, missing records `404`, duplicate keys or related-record deletion conflicts `409`, unavailable MongoDB `503`, and unexpected errors `500`. Contact and Lead create/update requests reject company/contact IDs that do not refer to existing records. A Contact cannot be deleted while a Lead references it; Company deletion is blocked while contacts or leads reference it. Related company/contact summaries are populated in contact and lead responses.

## Authentication

The API provides:

- `POST /api/auth/register` with `{ "name": "Your Name", "email": "you@example.com", "password": "at-least-12-characters" }`
- `POST /api/auth/login` with `{ "email": "you@example.com", "password": "your-password" }`
- `POST /api/auth/forgot-password` with `{ "email": "you@example.com" }`
- `POST /api/auth/reset-password` with `{ "token": "token-from-email-link", "password": "a-new-password-with-12-characters" }`
- `GET /api/auth/me` to retrieve the authenticated user's safe profile
- `PATCH /api/auth/me` with `{ "name": "Updated Name" }` to update the profile name
- `POST /api/auth/change-password` with `{ "currentPassword": "current-password", "newPassword": "a-new-password-with-12-characters" }`

Email addresses are trimmed and stored in lowercase. Passwords must be at least 12 characters and no more than 72 UTF-8 bytes; the API hashes them with bcrypt before saving. Successful registration returns HTTP 201; login returns HTTP 200. Both responses contain a safe user summary and a short-lived JWT, never a password or password hash. Invalid input returns HTTP 400, duplicate email returns HTTP 409, incorrect login returns a generic HTTP 401, unavailable database/auth configuration returns HTTP 503, and repeated attempts may return HTTP 429.

Send the returned token on Companies, Contacts, Leads, Campaigns, and authenticated account requests using `Authorization: Bearer <token>`. Registration, login, forgot-password, and reset-password are public. `/api/auth/me` and `/api/auth/change-password` require a valid token. The frontend keeps the token in memory only; signing out or refreshing the page clears it, so the user must sign in again. The backend default token lifetime is one hour.

### Password reset email setup

Password reset requests always return a generic response so callers cannot check whether an email belongs to an account. Reset tokens are random, single-use, stored only as SHA-256 hashes, and expire after 15 minutes. A successful password reset increments the account's authentication version, which invalidates existing access tokens; authenticated API requests check that version in MongoDB.

The project can send reset links through the Resend email API without an additional npm dependency. In the local, ignored `backend/.env`, configure `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`, `RESET_EMAIL_FROM` (a sender verified with the provider), and `APP_BASE_URL` (the frontend origin). Keep the API key only in `backend/.env`; never put it in a `VITE_` variable. Use HTTPS for a non-local `APP_BASE_URL`. Restart the backend after changing these settings.

With `EMAIL_PROVIDER=disabled` or incomplete email settings, the forgot-password endpoint still returns its generic response but does not create or reveal a reset token and sends no email. This is the safe default for local development; password reset delivery cannot be completed until a provider is configured. Automated tests use an in-process test mailer and do not send real email. The API does not log reset links or tokens. Provider delivery failures also keep the public response generic and clear the unused token.

Keep `JWT_SECRET` only in `backend/.env`. The sample secret in `backend/.env.example` is intentionally invalid and must be replaced locally. Use HTTPS in deployed environments. The login and registration rate limits currently use an in-process store; multi-instance deployments should use a shared rate-limit store.

The Account settings page lets a signed-in user update their display name and change their password. Email is read-only. Password changes require the current password, apply the same 12-character minimum and 72-byte maximum, increment the account's authentication version, and return a replacement JWT for the current session. Other tokens issued before the change are rejected by protected APIs. Profile endpoints return only the account ID, name, email, and timestamps.

### Roles and administrator setup

New accounts always receive the `user` role. Registration, profile updates, and password changes do not accept role changes. Admins can list accounts at `GET /api/admin/users?page=1&limit=20` and change another account's role with `PATCH /api/admin/users/:id/role` and `{ "role": "admin" }` or `{ "role": "user" }`. The list is paginated (20 by default, maximum 100) and contains safe profile fields only. Admin routes require an authenticated administrator on the backend. Role changes increment the target account's authentication version, invalidating that account's existing tokens. The last administrator and the signed-in administrator cannot be demoted.

There is no default or hardcoded admin account. To provision the first one, first register the trusted account normally. In MongoDB Atlas Data Explorer, open the MarketPulse database's `users` collection and edit that existing user's document: set `role` to `admin` and increment `authVersion` by one (if absent, set it to `1`). Save the document, then sign in again so the account receives a current session. Do not set a password or create an account through Data Explorer. Keep administrator access limited to trusted accounts.

### Activity audit log

Successful logins, profile updates, password resets/changes, role changes, Company, Contact, Lead, and Campaign writes, lead assignments and priority changes, and lead activity/follow-up writes create an `AuditLog` entry. Audit metadata contains only allowlisted field names, enum values, actor/target IDs, and safe labels; activity descriptions, request bodies, passwords, tokens, and secrets are never copied into logs. Admins can review entries at `GET /api/admin/audit-logs?page=1&limit=20`, with optional `action` and `entityType` filters. The Activity log page is visible only to admins, and the API independently enforces the same authorization.

Audit writes are awaited. A login does not return a JWT if its audit entry cannot be stored. For profile, password, role, or CRM changes, the database change may already have completed when audit storage fails; the API returns HTTP 503 instead of reporting success. Refresh or sign in again and check the current state before retrying. These operations are not rolled back automatically, so monitor audit-storage availability when operating the application.

### In-app notifications

The bell opens the signed-in user's Notifications page. Authenticated API routes are `GET /api/notifications?page=1&limit=20`, `GET /api/notifications/unread-count`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all`, and `DELETE /api/notifications/:id`. Lists are newest-first, default to 20 per page, and cap page size at 100. All reads and writes are scoped to the authenticated recipient; administrator role does not grant access to another user's notifications.

Lead and campaign status changes create one notification for each other registered user and exclude the actor. Lead assignment changes notify only the new assignee (unless the actor assigned it to themselves). The feed covers lead assignment, lead status transitions, and campaign status transitions; edits to other campaign fields do not generate notifications. Notifications contain generic messages and a safe Lead or Campaign reference, not raw record data. Status updates use compare-and-set behavior and notifications have a per-recipient unique event key, making retries idempotent when the status transition itself did not repeat. Assignment notifications are keyed to the assignment update and deduplicated for retries.

Notification creation is a best-effort side effect. If it fails, the successful status update is not rolled back and still returns its normal response; the server emits a generic notification-failure log without database details. There is no automatic retry queue, so a recipient may miss that notification. Notifications are automatically removed after 90 days by MongoDB TTL cleanup, including unread notifications; TTL cleanup is asynchronous and requires the database index to be available.

Email verification, refresh tokens, and general session management or manual token revocation are not implemented. Password reset, password change, and role changes invalidate previously issued access tokens. Do not expose the API publicly with real data until the deployment has an appropriate operational and access-control plan.
