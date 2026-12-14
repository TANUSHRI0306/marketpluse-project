# MarketPulse

MarketPulse is a beginner-friendly JavaScript and MERN project starter for a B2B sales and marketing intelligence platform. It currently contains only the development foundation; product features can be added from the project requirements.

## Requirements

- Node.js (LTS) and npm
- Git
- Visual Studio Code (recommended)
- MongoDB is optional for this starter. The health endpoint does not connect to a database.

## Setup on Windows

1. Open this folder in VS Code.
2. In the VS Code terminal, install project dependencies from the project root:

   ```powershell
   npm.cmd install
   npm.cmd install --prefix frontend
   npm.cmd install --prefix backend
   ```

3. Copy `backend/.env.example` to `backend/.env` if you want to customize local settings. The defaults are placeholders for local development; no real credentials are included.
4. Start both development servers from the project root:

   ```powershell
   npm.cmd run dev
   ```

The frontend is at <http://localhost:5173> and the API health check is at <http://localhost:5000/api/health>.

## Useful commands

- `npm.cmd run dev` — start frontend and backend together
- `npm.cmd run build` — build the frontend for production
- `npm.cmd run start:backend` — start only the backend

## Folders

- `frontend/` — React, Vite, and browser application code
- `backend/` — Express API and server configuration

MongoDB connection setup is intentionally left for a later step. The sample API does not connect to MongoDB, and no database availability is implied.
