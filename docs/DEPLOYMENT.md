# Deployment and setup

[Back to README](../README.md)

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

For local deployment checks, `backend/.env.example` lists the backend variables and `frontend/.env.local` can set `VITE_API_BASE_URL`. Keep actual environment files ignored. Render Blueprints do not interpolate service URLs, so those three URL values are deliberately entered in the dashboard. The first deploy still requires Render and Atlas accounts, a provisioned cluster/user, and an allowed network path.

The current authentication rate limits use process memory and are suitable for a single API instance; limits reset on restart and are not coordinated across multiple instances. Use one instance for the initial deployment or plan shared rate-limit storage before horizontally scaling.
