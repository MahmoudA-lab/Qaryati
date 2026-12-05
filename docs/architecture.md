# Qaryati System Architecture

## 1. Architecture Overview

Qaryati uses a layered modular monolith architecture with a React and TypeScript frontend, an Express REST API, and PostgreSQL persistence.

The backend is deployed as one application but organized into cohesive functional modules with clearly defined responsibilities.

Only the backend communicates directly with the database.

## 2. Architecture Diagram

```mermaid
flowchart TB
    Browser["Browser / React + TypeScript"]
    Nginx["Nginx / Frontend and Reverse Proxy"]
    Swagger["Swagger UI / OpenAPI"]

    subgraph API["Express.js Modular REST API"]
        Security["Helmet / CORS"]
        Tracing["Request ID / Morgan Logging"]
        Parser["JSON Parsing"]
        GeneralLimit["General Rate Limiter"]
        LoginLimit["Additional Login Rate Limiter"]
        Auth["Authentication"]
        Villages["Village Management"]
        Info["Village Information"]
        Geography["Geographic Relationships"]
        Weather["Weather"]
        Geocode["Geocoding"]
        Children["Village Resources"]
    end

    Prisma["Prisma ORM / Parameterized SQL"]
    DB[("PostgreSQL 15")]
    Nominatim["Nominatim"]
    OpenMeteo["Open-Meteo"]
    Wiki["Wikipedia / Wikidata"]
    OSM["OpenStreetMap Embed"]

    Browser --> Nginx
    Nginx --> Security
    Swagger --> Security

    Security --> Tracing
    Tracing --> Parser
    Parser --> GeneralLimit

    GeneralLimit --> LoginLimit
    LoginLimit --> Auth
    GeneralLimit --> Auth
    GeneralLimit --> Villages
    GeneralLimit --> Info
    GeneralLimit --> Geography
    GeneralLimit --> Weather
    GeneralLimit --> Geocode
    GeneralLimit --> Children

    Auth --> Prisma
    Villages --> Prisma
    Info --> Prisma
    Geography --> Prisma
    Weather --> Prisma
    Children --> Prisma

    Prisma --> DB

    Geocode --> Nominatim
    Weather --> OpenMeteo
    Info --> Wiki
    Browser --> OSM
```

Login requests pass through both the general limiter and the additional login limiter. Other requests pass through the general limiter.

## 3. Component Responsibilities

| Component | Responsibility |
| --- | --- |
| React / TypeScript | Presentation and user interaction |
| Nginx | Static asset delivery and reverse proxy |
| Express | HTTP routing and request processing |
| Authentication Module | JWT authentication and user management |
| Village Module | Village identities, search, and publication |
| Children Module | Population, names, events, landmarks, economy, and facilities |
| Geography Module | Relationships between villages |
| Village Information Module | Local and supplementary external lookup |
| Geocoding Module | Geographic search |
| Weather Module | Current weather retrieval |
| Prisma | Relational persistence and migrations |
| PostgreSQL | Structured data storage and constraints |
| Swagger | Interactive API documentation |

## 4. Request Processing

A typical request passes through:

1. HTTP security headers and CORS.
2. Request correlation identifier generation.
3. Request logging.
4. JSON parsing and request-size enforcement.
5. General rate limiting.
6. Additional login rate limiting when applicable.
7. Authentication and authorization for protected routes.
8. Request validation and application logic.
9. Database access or external-provider communication.
10. JSON response or structured error handling.

The backend remains authoritative for authorization, publication visibility, and data integrity.

## 5. Data Persistence

PostgreSQL stores village identities and associated historical, geographic, demographic, and community records.

Prisma provides ORM access, schema management, and versioned migrations.

Foreign keys, unique constraints, and indexes support relational integrity and query efficiency.

Village-owned resources are associated with their parent village. Important mutations and corresponding audit records are written transactionally where implemented.

Parameterized native SQL is used for population aggregation.

See [Database ERD](ERD.md).

## 6. Security Architecture

The security model includes:

- JWT authentication.
- Role-based authorization.
- Password hashing.
- Request validation.
- Helmet security headers.
- Configurable CORS.
- Request body size limits.
- Configurable request throttling.
- Structured error responses.
- Request tracing and audit logging.

Public content visibility is controlled by the backend.

### Rate Limiting

The original global limit allowed 200 requests per client within 15 minutes.

Measured load testing identified this policy as the cause of 100 rejected requests in a 300-request read scenario.

The revised configuration provides:

| Policy | Default Limit |
| --- | --- |
| General Requests | 600 per 15 minutes |
| Additional Login Limit | 20 per 15 minutes |

Both limits can be configured through environment variables.

Login requests pass through both limiters, providing stricter protection against repeated authentication attempts.

Logging occurs before rate limiting so that rejected requests remain observable.

HTTP 429 responses include a structured error and request ID.

See [ADR-004](ADR-004-rate-limiting.md).

## 7. External Integrations

External information is supplementary to managed local village records.

The system integrates:

- Nominatim for geocoding.
- Open-Meteo for weather information.
- Wikipedia for supplementary knowledge.
- Wikidata for structured knowledge.
- OpenStreetMap for frontend geographic visualization.

External integration modules isolate provider-specific responsibilities.

Timeouts and failure handling reduce the impact of unreliable providers.

Nominatim uses a 10-minute in-memory cache.

Production usage requires appropriate provider-wide throttling or a suitable alternative provider.

## 8. Deployment Architecture

```mermaid
flowchart LR
    User["Browser"]

    subgraph Docker["Docker Compose"]
        Frontend["Frontend / Nginx"]
        Backend["Node.js / Express"]
        Database[("PostgreSQL")]
        Volume[("Persistent pgdata volume")]

        Frontend --> Backend
        Backend --> Database
        Database --> Volume
    end

    User -->|Port 3000| Frontend
    User -->|Port 8000 / API and Swagger| Backend
```

| Service | Host Port |
| --- | --- |
| Frontend | 3000 |
| Backend | 8000 |
| PostgreSQL | Configurable; default 5432 |

The verified local environment used host port 5433 for PostgreSQL.

Nginx proxies API and documentation requests to the backend.

The browser never connects directly to PostgreSQL.

The backend executes Prisma migrations before starting.

## 9. Performance and Observability

Performance and operational quality are evaluated using:

- Grafana k6.
- HTTP response status checks.
- Average response time.
- P95 latency.
- Request throughput.
- Successful request throughput.
- Error rate.
- Morgan HTTP logs.
- Correlation identifiers.
- Health endpoint verification.

The final read test completed 300 successful requests with zero failures.

The final write test completed 60 authenticated village creations with zero failures.

All 110 existing automated tests passed after the rate-limiting changes.

See [Performance Report](PERFORMANCE_REPORT.md).

## 10. Architectural Trade-offs

The modular monolith simplifies deployment, debugging, testing, and transactional data management.

Its limitations include shared process resources and the inability to independently scale modules without further architectural changes.

In-memory rate-limiting counters and caching are suitable for the current single-instance educational deployment.

A multi-instance deployment would require shared rate-limiting state, trusted proxy configuration, and appropriate provider throttling.

The health endpoint confirms that the application responds but does not constitute comprehensive dependency readiness monitoring.

## 11. Related Decisions

- [ADR-001: Modular Monolith](ADR-001-architecture.md)
- [ADR-002: PostgreSQL and Prisma](ADR-002-persistence.md)
- [ADR-003: External Geocoding](ADR-003-external-api.md)
- [ADR-004: Configurable Rate Limiting](ADR-004-rate-limiting.md)