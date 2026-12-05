# Qaryati — Palestinian Villages Knowledge Platform

Qaryati is a full-stack educational project developed for Advanced Software Engineering, Fall 2026, at An-Najah National University.

The platform organizes reliable, structured information about Palestinian villages into a searchable, Arabic-first digital knowledge archive with role-based content management, historical records, geographic relationships, population statistics, and external knowledge integrations.

## Project Overview

Qaryati provides:

- Structured village identities and administrative information.
- Current, alternative, and historical village names.
- Historical population records with source references.
- Historical events, heritage, and landmarks.
- Agriculture, local economy, and public facilities.
- Geographic relationships between villages.
- Role-based authentication and authorization.
- Auditable content management.
- Interactive maps and live weather information.
- External village-information lookup.
- An Arabic-first web interface and administrative dashboard.

## Technology Stack

| Technology | Responsibility |
| --- | --- |
| Node.js | Backend runtime |
| Express.js | REST API and middleware |
| React | Frontend user interface |
| TypeScript | Typed frontend development |
| Vite | Frontend development and build tooling |
| Nginx | Static frontend hosting and reverse proxy |
| PostgreSQL 15 | Relational database |
| Prisma | ORM, migrations, and database access |
| Zod | Request validation |
| JWT | Stateless authentication |
| bcryptjs | Password hashing |
| Helmet | HTTP security headers |
| Morgan | HTTP request logging |
| Express Rate Limit | Request throttling |
| Swagger / OpenAPI | API documentation |
| Jest / Supertest | Automated testing |
| Grafana k6 | Performance and load testing |
| Docker Compose | Reproducible application deployment |
| Git / GitHub | Version control and collaboration |

## Getting Started with Docker

### Prerequisites

- Docker Desktop with Docker Compose.
- Git.
- Node.js and npm for local development and automated tests.

### Environment Configuration

Copy `.env.example` to `.env`.

Replace the example JWT secret with a strong, private random secret.

Never commit the real `.env` file.

The PostgreSQL host port can be changed using `DB_PORT` if port 5432 is already occupied.

### Start the Application

```powershell
docker compose up -d --build
```

Check container status:

```powershell
docker compose ps
```

Verify the API:

```powershell
curl.exe http://localhost:8000/health
```

Expected response:

```json
{
  "status": "ok",
  "version": "v1"
}
```

### Local Application URLs

| Service | URL |
| --- | --- |
| Web Application | http://localhost:3000 |
| Backend API | http://localhost:8000 |
| Swagger UI | http://localhost:8000/api-docs/ |
| OpenAPI JSON | http://localhost:8000/api-docs.json |
| Health Check | http://localhost:8000/health |

These are local development URLs, not public submission or production URLs.

### Bootstrap an Administrator

Use your own secure credentials.

```bash
docker compose exec -e ADMIN_EMAIL=admin@example.com -e ADMIN_PASSWORD=replace-with-strong-password api npm run db:seed
```

The seed command creates an administrator if the specified email does not exist. It does not reset an existing user's password.

No village records are seeded automatically.

### Database Migrations

The API container executes `prisma migrate deploy` before starting the server.

Two versioned database migrations are committed under `prisma/migrations/`.

Local verification on 5 December 2026 confirmed that no pending migrations remained.

## Authentication and Authorization

Authenticate using:

```http
POST /api/v1/auth/login
```

Example request:

```json
{
  "email": "admin@example.com",
  "password": "replace-with-strong-password"
}
```

Use the returned JWT for protected endpoints:

```http
Authorization: Bearer YOUR_TOKEN
```

### Roles

| Role | Responsibilities |
| --- | --- |
| ADMIN | Administrative operations and content management |
| EDITOR | Creating and editing village information |
| VERIFIER | Reviewing and changing publication status |
| VIEWER | Authorized read operations |

The backend is authoritative for authentication, authorization, and publication visibility.

Public users can access published and verified village records. Draft and archived records are excluded from public responses.

Village edits and nested content modifications reset publication status to DRAFT where applicable.

## API Endpoints

| Method | Path | Authorization |
| --- | --- | --- |
| GET | `/health` | Public |
| GET | `/api/v1/village-info?name=Sebastia` | Public |
| POST | `/api/v1/auth/login` | Public |
| GET | `/api/v1/auth/me` | Authenticated |
| POST | `/api/v1/auth/users` | ADMIN |
| GET | `/api/v1/villages` | Public; published/verified |
| GET | `/api/v1/villages/:id` | Public; published/verified |
| GET | `/api/v1/villages/:villageId/weather` | Public; visible villages with coordinates |
| GET | `/api/v1/villages/stats/population` | Public |
| POST | `/api/v1/villages` | ADMIN/EDITOR |
| PATCH | `/api/v1/villages/:id` | ADMIN/EDITOR |
| PATCH | `/api/v1/villages/:id/status` | ADMIN/VERIFIER |
| GET | `/api/v1/villages/:villageId/:resource` | Public; published/verified |
| POST | `/api/v1/villages/:villageId/:resource` | ADMIN/EDITOR |
| PATCH | `/api/v1/villages/:villageId/:resource/:id` | ADMIN/EDITOR |
| DELETE | `/api/v1/villages/:villageId/:resource/:id` | ADMIN |
| GET | `/api/v1/geocode?q=Sebastia` | ADMIN/EDITOR/VERIFIER |

Supported child resources:

- `names`
- `populations`
- `events`
- `landmarks`
- `economy`
- `facilities`

Payload schemas are defined in `src/modules/children.js`.

Nested mutations write audit records within the same database transaction and reset village publication status where applicable.

### Village Search and Pagination

```http
GET /api/v1/villages?page=1&limit=10&search=...&governorate=...&sort=currentNameAr&order=asc
```

### Create a Village

```bash
curl -X POST http://localhost:8000/api/v1/villages \
  -H 'Content-Type: application/json' \
  -H 'Authorization: Bearer YOUR_TOKEN' \
  -d '{"slug":"example-village","currentNameAr":"قرية تجريبية","governorate":"NABLUS"}'
```

Use the returned village UUID for nested records and publication status changes.

### Geographic Relationships

Village relationships are undirected and stored in canonical village ID order, preventing duplicate A-B and B-A records.

| Method | Path | Authorization |
| --- | --- | --- |
| GET | `/api/v1/villages/:villageId/relations` | Visible relationships |
| POST | `/api/v1/villages/:villageId/relations` | ADMIN/EDITOR |
| PATCH | `/api/v1/villages/:villageId/relations/:relationId` | ADMIN/EDITOR |
| DELETE | `/api/v1/villages/:villageId/relations/:relationId` | ADMIN |

Creation, update, and deletion produce audit records.

The corresponding migration is `20261126000000_add_village_relations`.

## Architecture

Qaryati follows a layered modular monolith architecture.

The Express backend is deployed as a single application organized into cohesive functional modules. React provides the browser interface, Nginx serves the frontend and proxies API requests, and PostgreSQL provides persistent relational storage through Prisma.

Core backend modules:

- Authentication.
- Villages.
- Nested village resources.
- Geographic relationships.
- Village-information lookup.
- Geocoding.
- Weather.

Zod validates incoming requests. PostgreSQL constraints enforce relational integrity. Important modifications are audited, and related writes are transactional.

Parameterized native SQL is demonstrated by the population statistics endpoint.

See [System Architecture](docs/architecture.md) and [Database ERD](docs/ERD.md).

## External Integrations

| Integration | Purpose |
| --- | --- |
| Nominatim | Geographic search and geocoding |
| Open-Meteo | Current weather information |
| Wikipedia | Supplementary village knowledge |
| Wikidata | Structured external knowledge |
| OpenStreetMap | Geographic visualization in the frontend |

Nominatim requests use a timeout and a 10-minute in-memory cache.

External integrations are supplementary and do not replace the local database as the authoritative source for managed village records.

Production use of the public Nominatim service requires an appropriate provider-wide throttle or an alternative provider.

## Security and Operational Quality

The application uses:

- JWT authentication.
- Role-based access control.
- Password hashing.
- Request validation.
- HTTP security headers.
- Configurable CORS.
- JSON request size limits.
- Configurable rate limiting.
- Request correlation identifiers.
- Structured error responses.
- Audit logging.

### Rate Limiting

Following measured performance testing, the request-limiting policy was improved.

| Setting | Default |
| --- | --- |
| `RATE_LIMIT_MAX` | 600 |
| `AUTH_RATE_LIMIT_MAX` | 20 |
| Rate-limit window | 15 minutes |

The general limiter applies globally. Login requests also pass through an additional, stricter limiter.

Rejected requests return HTTP 429 with a structured JSON error and a request identifier.

HTTP logging occurs before rate limiting so rejected requests can be traced.

These defaults are intended for the educational deployment and are configurable for other environments.

## Automated Testing

Run from the repository root:

```powershell
npm ci
npx prisma generate
npm test
```

Jest and Supertest cover eight test suites, including authentication, village resources, geographic relationships, geocoding, weather, village-information lookup, and health checks.

The test setup uses mocked dependencies and rejects a database URL outside the designated `qaryati_test` database.

### Verified Results — 5 December 2026

| Metric | Result |
| --- | --- |
| Test Suites | 8/8 passed |
| Automated Tests | 110/110 passed |
| Failed Tests | 0 |
| Regression Test Duration | 3.901 seconds |

These automated results are supplemented by live Docker, database, and browser verification.

## Performance Testing

Performance tests were executed with Grafana k6 through Docker on 5 December 2026.

Two scenarios were evaluated:

- Read-heavy village-list retrieval: 10 virtual users for 30 seconds.
- Authenticated village creation: 2 virtual users for 30 seconds.

### Read Performance

| Metric | Before | After |
| --- | ---: | ---: |
| Total Requests | 300 | 300 |
| Successful Requests | 200 | 300 |
| Failed Requests | 100 | 0 |
| Average Response Time | 14.78 ms | 19.21 ms |
| Overall P95 Latency | 19.22 ms | 25.10 ms |
| Successful Requests Average | 20.65 ms | 19.21 ms |
| Successful Requests P95 | 28.89 ms | 25.10 ms |
| Total Throughput | 9.84 req/s | 9.80 req/s |
| Successful Throughput | 6.56 req/s | 9.80 req/s |
| Error Rate | 33.33% | 0.00% |

The original global rate limiter rejected 100 requests with HTTP 429.

Configurable rate limiting eliminated these rejections under the same tested workload. Successful request throughput increased by approximately 49.3%.

The overall latency increased because all requests were processed instead of some being rejected early. No database execution-speed improvement is claimed.

### Write Performance

| Metric | Before | After |
| --- | ---: | ---: |
| Total Requests | 60 | 60 |
| Successful Requests | 60 | 60 |
| Average Response Time | 13.79 ms | 12.02 ms |
| P95 Latency | 31.05 ms | 14.72 ms |
| Throughput | 1.9707 req/s | 1.9745 req/s |
| Error Rate | 0.00% | 0.00% |

The final write test passed all configured thresholds.

The observed latency reduction is not treated as proof of a direct causal improvement because the experiments used a limited number of runs and different initial database sizes.

### Security Verification

Twenty invalid login attempts returned HTTP 401. Attempts 21 through 25 returned HTTP 429.

All five rate-limited requests were visible in the application logs with request identifiers.

### Reproduce the Tests

Read scenario:

```powershell
docker run --rm -v "${PWD}/performance:/scripts" -e BASE_URL=http://host.docker.internal:8000 grafana/k6 run /scripts/read.js
```

Authenticated write scenario:

```powershell
$env:TOKEN = Read-Host "Enter JWT Token"
```

```powershell
docker run --rm -v "${PWD}/performance:/scripts" -e BASE_URL=http://host.docker.internal:8000 -e TOKEN grafana/k6 run /scripts/write.js
```

```powershell
Remove-Item Env:TOKEN
```

Run write tests only against an isolated or disposable test database because they create village records.

Reset rate-limiter state between controlled experiments and ensure the API is ready before starting each test.

See the [Performance Report](docs/PERFORMANCE_REPORT.md) for the full methodology, results, optimization analysis, and limitations.

## Web Frontend

Qaryati includes an Arabic-first React and TypeScript frontend located in `frontend/`.

The frontend provides public village browsing, search, village details, geographic visualization, weather retrieval, authentication, and administrative content management.

### Run with Docker

```powershell
docker compose up -d --build
```

Open http://localhost:3000.

Nginx serves the built frontend and proxies `/api`, `/health`, and `/api-docs` to the Express backend.

### Frontend Development

```powershell
docker compose up -d db api
cd frontend
npm ci
npm run dev
```

Open http://localhost:5173.

Vite proxies backend requests to http://localhost:8000 by default.

See [Frontend README](frontend/README.md) and [Frontend Verification Guide](FRONTEND_TESTING.md).

## Additional Features Beyond the Original Scope

The original project specification focused primarily on backend engineering. Qaryati extends that scope through:

- A complete web frontend.
- Arabic-first user experience and right-to-left layout.
- A dedicated administrative dashboard.
- Interactive geographic visualization.
- Current weather integration.
- Supplementary Wikipedia and Wikidata information.
- Multi-source village lookup.
- Aggregated population statistics.

These additions extend the platform while preserving its original knowledge-management purpose.

## Documentation

- [System Architecture](docs/architecture.md)
- [Database ERD](docs/ERD.md)
- [ADR-001: Modular Monolith](docs/ADR-001-architecture.md)
- [ADR-002: PostgreSQL and Prisma](docs/ADR-002-persistence.md)
- [ADR-003: External Geocoding](docs/ADR-003-external-api.md)
- [ADR-004: Rate Limiting](docs/ADR-004-rate-limiting.md)
- [Performance Report](docs/PERFORMANCE_REPORT.md)
- [Frontend Verification](FRONTEND_TESTING.md)
- [Project Documentation PDF](docs/Qaryati_Project_Documentation.pdf)

## Final Verification and Limitations

Local verification on 5 December 2026 confirmed:

- Successful Docker build and startup.
- Healthy PostgreSQL service.
- HTTP 200 from the health endpoint.
- No pending database migrations.
- Successful administrator authentication.
- Working village details and map display.
- 110 passing automated tests.
- Passing final read and write performance thresholds.
- Verified login rate limiting.
- Successful database backup and test-data cleanup.

The performance experiments were conducted locally with a small dataset and controlled workloads. They do not establish maximum production capacity.

Production hosting, distributed rate limiting, comprehensive live-database testing, token revocation, stronger browser token storage, provider-wide throttling, and continuous integration remain potential future improvements.

Use strong private credentials and HTTPS for public deployment.

Public API documentation and submission links must be verified separately.

## Academic Context

Advanced Software Engineering — Fall 2026

An-Najah National University

Qaryati demonstrates the software engineering lifecycle through requirements analysis, architecture, relational data modeling, implementation, testing, security, performance evaluation, documentation, and version-controlled collaboration.