# Qaryati — executable educational backend

**Independent reference implementation** for the Fall 2026 course brief; it does not modify or replace an existing team repository. Uses JavaScript, Node.js, Express, Prisma, PostgreSQL, Docker and JWT.

## Start with Docker

1. Copy `.env.example` to `.env` and replace `JWT_SECRET` with a long random secret. Docker Compose uses this value.
2. `docker compose up --build -d`
3. `curl http://localhost:8000/health`
4. Bootstrap admin (use your own secrets; never commit them):
   ```bash
   docker compose exec -e ADMIN_EMAIL=admin@example.com -e ADMIN_PASSWORD='replace-with-strong-password' api npm run db:seed
   ```
5. POST `/api/v1/auth/login` with JSON `{"email":"admin@example.com","password":"replace-with-strong-password"}` to receive a JWT.
6. Send header `Authorization: Bearer <token>` for protected operations.

Docker uses `prisma db push` for demo bootstrap, not versioned migrations. **Before production-style deployment, create and commit a migration** using `npx prisma migrate dev --name init` in a configured local environment, then use `prisma migrate deploy`. No migration was generated or verified against a real DB in this artifact.

## API endpoints

See the [entity-relationship diagram](docs/ERD.md) for the village records and their relationships.

To look up a village by name, open `/api-docs`, select `GET /api/v1/village-info`, choose **Try it out**, enter **سبسطية**, and select **Execute**. The response lists public Qaryati records with their population history and landmarks, alongside matching Wikipedia summaries and source links. The lookup can return a Wikipedia article even before a village has a public local record.

| Method | Path | Authorization |
| --- | --- | --- |
| GET | `/health` | Public |
| GET | `/api/v1/village-info?name=سبسطية` | Public |
| POST | `/api/v1/auth/login` | Public |
| GET | `/api/v1/auth/me` | Any signed-in user |
| POST | `/api/v1/auth/users` | ADMIN |
| GET | `/api/v1/villages?page=1&limit=10&search=...&governorate=...&sort=currentNameAr&order=asc` | Public; published/verified |
| GET | `/api/v1/villages/:id` | Public; published/verified |
| GET | `/api/v1/villages/:villageId/weather` | Public; published/verified villages with coordinates |
| GET | `/api/v1/villages/stats/population` | Public, latest record by village |
| POST | `/api/v1/villages` | ADMIN/EDITOR |
| PATCH | `/api/v1/villages/:id` | ADMIN/EDITOR; resets status to DRAFT |
| PATCH | `/api/v1/villages/:id/status` | ADMIN/VERIFIER |
| GET | `/api/v1/villages/:villageId/:resource` | Public; published/verified |
| POST | `/api/v1/villages/:villageId/:resource` | ADMIN/EDITOR |
| PATCH | `/api/v1/villages/:villageId/:resource/:id` | ADMIN/EDITOR |
| DELETE | `/api/v1/villages/:villageId/:resource/:id` | ADMIN |
| GET | `/api/v1/geocode?q=Sebastia` | Signed-in ADMIN/EDITOR/VERIFIER |

Child `:resource` options: `names`, `populations`, `events`, `landmarks`, `economy`, `facilities`. Payload schemas are in `src/modules/children.js`. Nested mutations write audit records in the same DB transaction and reset village status to DRAFT. Native raw SQL is demonstrated by the population stats endpoint.

**Example** after login:
```bash
curl -X POST http://localhost:8000/api/v1/villages \
 -H 'Content-Type: application/json' -H 'Authorization: Bearer YOUR_TOKEN' \
 -d '{"slug":"example-village","currentNameAr":"قرية تجريبية","governorate":"NABLUS"}'
```
Use the returned village UUID for nested records and status changes. `GET /api/v1/villages` intentionally hides drafts until verified/published.

## Tests & load tests
- `npm install && npx prisma generate && npm test` for small route smoke tests (no live database needed for these tests).
- `k6 run performance/read.js` and `TOKEN=... k6 run performance/write.js` when k6 is installed and the API is running.
- Load tests *have not been executed*. Collect p95, average time, throughput, error rate and before/after evidence before submission.

## Architecture
Layered modular monolith: Express endpoints route to domain operations and Prisma persistence. Core modules: villages, nested village records, auth and geocoding. PostgreSQL foreign keys and unique constraints maintain integrity; Zod validates inputs; audit writes are transactional. The Nominatim provider is isolated in a geocoding module with timeout and 10-minute in-memory cache. Its use is subject to provider usage policy; **production usage should implement an explicit global request throttle (max 1 request/sec for the public service) or switch to a suitable provider**.

## Deliberate gaps before course submission
- Review stronger authorization (the demo JWT role is trusted for token lifetime; changed roles are not rechecked on each request); consider revocation.
- Improve confidential data redaction for logs, correlation IDs, integration tests with real PostgreSQL, and API-Dog/OpenAPI documentation.
- Add source conflict resolution and stronger provenance verification, canonical governorate list, near-city geographic links, more detailed heritage/culture modeling, and review workflows.
- Replace dev schema sync with committed SQL migrations; add automated CI checks, optimized indexes based on query plans, and measured k6 before/after results.
- Generate the architecture diagram, three ADRs, and team PR evidence; assess privacy/security and service usage policies.

This project is a substantial **working implementation to start from**, not a claim of complete grading compliance or a system verified end-to-end in Docker.

## Geographic relationships between villages

The API supports undirected relationships between villages. Each pair is stored in canonical village ID order, preventing duplicate A-B and B-A records.

- `GET /api/v1/villages/:villageId/relations` — list visible relationships for a village.
- `POST /api/v1/villages/:villageId/relations` — create a relationship (ADMIN or EDITOR).
- `PATCH /api/v1/villages/:villageId/relations/:relationId` — update a relationship (ADMIN or EDITOR).
- `DELETE /api/v1/villages/:villageId/relations/:relationId` — delete a relationship (ADMIN only).

Creation, update, and deletion write audit log entries. The database migration is `20261126000000_add_village_relations`.


## Web frontend

Qaryati now includes an Arabic-first React + TypeScript frontend in `frontend/`.

### Run the complete stack with Docker

Set `JWT_SECRET` in the root `.env` file (do not commit `.env`), then run:

```powershell
docker compose up -d --build
```

Open the web application at http://localhost:3000. The frontend container serves the built website and proxies `/api`, `/health`, and `/api-docs` to the existing Express API container. PostgreSQL remains the same database service and is accessed only by the backend through Prisma.

### Run frontend separately during development

```powershell
docker compose up -d db api
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173. Vite proxies API requests to http://localhost:8000 by default.

See `frontend/README.md` for details. The frontend does not add or seed sample village records.

For the full manual verification checklist, see [`FRONTEND_TESTING.md`](FRONTEND_TESTING.md).
