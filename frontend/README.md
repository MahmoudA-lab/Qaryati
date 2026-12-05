# Qaryati Frontend

Arabic-first RTL React + TypeScript frontend for the existing Qaryati Express API.

## Local development

1. Start the existing backend and PostgreSQL database from the repository root:

   ```powershell
   docker compose up -d db api
   ```

2. Install frontend dependencies:

   ```powershell
   cd frontend
   npm install
   ```

3. Start the Vite development server:

   ```powershell
   npm run dev
   ```

4. Open http://localhost:5173. Vite proxies `/api` and `/health` requests to `http://localhost:8000`.

For Swagger during Vite development, open the backend directly at http://localhost:8000/api-docs/. If the backend uses a different port, set `VITE_PROXY_TARGET` in the shell environment before running Vite (for example, in PowerShell: `$env:VITE_PROXY_TARGET = "http://localhost:8001"`).

## Full Docker Compose

From the repository root:

```powershell
docker compose up -d --build
```

Open http://localhost:3000. Nginx serves the frontend and proxies API requests to the existing Express API container. The frontend does not connect directly to PostgreSQL; all database access remains through Express + Prisma.

## Implemented screens

- Public homepage and published village directory with search, governorate filter and pagination.
- Village detail page with historical/geographic information, OpenStreetMap embed, population and resource summaries, relations and current weather.
- Knowledge lookup through the existing village-info endpoint.
- JWT login and role-aware administration.
- Create/update villages and change publication status using existing backend permissions.
- Add supported child records (names, populations, events, landmarks, economy and facilities).

## Notes

- The API's public endpoints determine which villages are visible to anonymous visitors.
- Admin users can see draft records after signing in; the backend remains authoritative for permissions.
- JWT is kept in browser localStorage for this first local project version. Use HTTPS and consider an HttpOnly cookie/BFF approach before public production deployment.
- No sample villages are seeded by the frontend. It displays records returned by the connected database.
