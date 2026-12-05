# Qaryati frontend — local verification guide

The frontend is designed to use the existing Express API and PostgreSQL database. It does not connect to PostgreSQL directly and does not run migrations or seed data.

## Before starting

- Keep your existing root `.env` file; this source bundle intentionally does not contain `.env`.
- Confirm `JWT_SECRET` is set to at least 32 characters.
- Keep the `DB_PORT` value that you already use for DBeaver (the project has previously used host port `5433`).
- Make sure host ports `3000` and `8000` are available. Stop any duplicate Qaryati API container that is already binding port `8000` before starting this Compose project.
- Do not run `docker compose down -v`; that command deletes the PostgreSQL volume.

## Start the complete stack

From the repository root:

```powershell
docker compose up -d --build
docker compose ps
```

Expected services:
- `db`: `healthy`
- `api`: `Up`
- `frontend`: `Up`

Open the website:

- Frontend: http://localhost:3000
- API health: http://localhost:8000/health
- Swagger: http://localhost:3000/api-docs/

The frontend container proxies `/api/*`, `/health`, and `/api-docs` to the existing API container.

## Functional checks

1. **Public directory** — open the homepage and choose “استكشف القرى”. The list, search, governorate filter and pagination should use `GET /api/v1/villages`. Anonymous users only receive `PUBLISHED` and `VERIFIED` villages according to the backend.
2. **Village details** — open a published village. The detail page loads `GET /api/v1/villages/:id`, its names/population/events/landmarks/economy/facilities and geographic relations. If the village has coordinates, the OpenStreetMap frame is displayed.
3. **Weather** — on a published village with valid latitude and longitude, choose “عرض الطقس الحالي”. The response comes from the existing Open-Meteo-backed endpoint.
4. **Knowledge lookup** — search for a village in “بحث موسّع”. This calls `/api/v1/village-info`. The external lookup result is not automatically inserted into PostgreSQL.
5. **Admin login** — choose “دخول الإدارة” and use an existing ADMIN/EDITOR/VERIFIER account created in the backend. No default account or password is added by the frontend.
6. **Create a village** — sign in as ADMIN or EDITOR, add a village, and verify that it is created as `DRAFT`. Check the `Village` table in DBeaver. Use a unique slug.
7. **Edit a village** — edit an existing record. The backend intentionally resets its status to `DRAFT` for review.
8. **Publish** — sign in as ADMIN or VERIFIER and publish the draft. Verify the status in DBeaver, then sign out and confirm that the village appears in the public directory.
9. **Child record** — sign in as ADMIN or EDITOR, open a village and add a population/name/event/landmark/economy/facility record. The API remains responsible for validating and storing it.

## If something does not work

```powershell
docker compose ps
docker compose logs --tail=100 api
docker compose logs --tail=100 frontend
docker compose logs --tail=100 db
```

Common causes:
- Port `8000` is already allocated by another API container.
- Port `3000` is already used by another application.
- `JWT_SECRET` is missing or shorter than 32 characters.
- Database host port conflicts with another PostgreSQL instance. Preserve your existing `DB_PORT` setting.
- There are no published/verified villages yet, so the public directory is correctly empty. Sign in as an authorized user and publish an existing draft after reviewing it.

## Safe cleanup

To stop containers without deleting database records:

```powershell
docker compose stop
```

Do not use `docker compose down -v` unless you intentionally want to delete the local PostgreSQL data volume.

## Recorded verification — 5 December 2026

Developer-provided terminal output and screenshots establish the following local results:

| Check | Result |
|---|---|
| Docker startup and PostgreSQL health | Passed |
| Health endpoint | HTTP 200, version v1 |
| Jest/Supertest | 8 suites, 110 tests passed; 3.316 seconds in the reported frontend-integrated run |
| Frontend homepage | Displayed |
| Administrator authentication and dashboard | Displayed after correcting login details |
| Village details and map | Displayed; related-resource API requests returned HTTP 200 |

Other checklist items remain to be individually confirmed; no independent browser automation or fresh-database test is claimed.
