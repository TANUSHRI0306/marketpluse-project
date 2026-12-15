# MarketPulse

MarketPulse is a B2B sales and marketing CRM where teams manage companies, contacts, leads and campaigns, track a lead pipeline, and view analytics.

## Table of contents

- [Key features](#key-features)
- [Screenshots](#screenshots)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Quick start](#quick-start)
- [Demo access](#demo-access)
- [Useful commands](#useful-commands)
- [Documentation](#documentation)
- [Known limitations and future work](#known-limitations-and-future-work)
- [Author and license](#author-and-license)

## Key features

- Authentication with user and administrator roles.
- Create, view, update, and delete companies, contacts, leads, and campaigns.
- Search across CRM records with global search.
- Track leads through a pipeline and update their status.
- Assign leads and manage activity timelines and follow-ups.
- View workspace totals and analytics on the dashboard.
- Import and export CRM records as CSV files.
- Review administrative audit logs.
- Receive in-app notifications for lead assignments and status changes.

## Screenshots

![MarketPulse dashboard](docs/screenshots/dashboard.png)

![MarketPulse lead pipeline](docs/screenshots/pipeline.png)

![MarketPulse lead details](docs/screenshots/lead-detail.png)

![MarketPulse CSV import](docs/screenshots/csv-import.png)

## Tech stack

- React, Vite, and Axios
- Express and Node.js
- MongoDB Atlas and Mongoose
- JSON Web Tokens (`jsonwebtoken`) and `bcryptjs`
- Resend email API for optional password reset emails
- Render deployment Blueprint

## Project structure

```text
backend/
  src/models/
frontend/
  src/api/
docs/
  API.md
  DEPLOYMENT.md
  CSV-IMPORT.md
  screenshots/
    .gitkeep
README.md
README.old.md
render.yaml
```

## Quick start

1. Clone the repository with `git clone <your-repo-url>`, then enter `marketpluse-project`.
2. Install dependencies with `npm install`, `npm install --prefix frontend`, and `npm install --prefix backend`.
3. Copy `backend/.env.example` to `backend/.env` (PowerShell: `Copy-Item backend/.env.example backend/.env`), then set `MONGODB_URI` and a random `JWT_SECRET` of at least 32 bytes. Keep credentials in the ignored `.env` file.
4. Start the frontend and backend from the project root with `npm run dev`.

Windows PowerShell users may need `npm.cmd` instead of `npm`.

The frontend runs at <http://localhost:5173>, the API at <http://localhost:5000>, and the database health check is <http://localhost:5000/api/health>.

## Demo access

- Live demo: _add your deployed link here_
- Demo email: _add demo email here_
- Demo password: _add demo password here_

There is no seed script. See [Roles and administrator setup](docs/API.md#roles-and-administrator-setup) for initial administrator setup.

## Useful commands

Root scripts:

- `npm run dev` — start frontend and backend
- `npm run build` — build the frontend
- `npm run start:backend` — start the backend

Backend scripts (run with `--prefix backend`):

- `dev`, `start`, `test`, `test:unit`, `test:integration`, `test:all`

Frontend scripts (run with `--prefix frontend`):

- `dev`, `test`, `build`, `preview`

Production frontend builds require an HTTPS `VITE_API_BASE_URL` ending in `/api`.

## Documentation

- [Deployment and setup](docs/DEPLOYMENT.md)
- [API and backend guide](docs/API.md)
- [CSV import and export](docs/CSV-IMPORT.md)

## Known limitations and future work

- Authentication rate limits use in-memory storage and are not shared across multiple API instances.
- Email verification and refresh tokens are not implemented.
- Access tokens stay in memory, so refreshing the page signs the user out.
- Follow-ups have no automatic reminder scheduler.
- Notifications are best-effort and do not have an automatic retry queue.
- Lead status history and revenue tracking are not implemented; analytics use current status and entered campaign budgets.

## Author and license

- Author: _add your name here_
- License: _add your license here_
