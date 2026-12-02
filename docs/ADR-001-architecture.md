<<<<<<< HEAD
# ADR-001 — Modular Monolith with Express

## Status
Proposed

## Context
Qaryati is a backend API developed by a small student team. The system contains related capabilities such as authentication, village management, village information, geographic relations, geocoding, and weather retrieval.

These capabilities need clear boundaries, but deploying and operating a separate service for each capability would add infrastructure and coordination overhead that is not justified by the current project scope.

## Decision
Use a **modular monolith** built with **Node.js and Express.js**.

The API is deployed as one application, while its code is organized into modules. Each module owns a related set of routes and application behavior. Shared middleware handles cross-cutting concerns such as security headers, CORS, rate limiting, and request logging.

The high-level component diagram is maintained in [`architecture.md`](./architecture.md).

## Consequences

### Benefits
- One API deployment is simpler to build, run, and maintain.
- Related functionality is separated into modules, making the code easier to navigate.
- Modules can share application infrastructure without introducing inter-service network calls.
- The approach is suitable for the current team size and project scope.

### Trade-offs
- Modules are deployed and scaled together.
- A failure or resource-intensive workload in one part of the application can affect the whole API.
- Module boundaries must be maintained through code organization and review.

## Revisit this decision when
Consider extracting a module into a separate service if it develops independent scaling, deployment, availability, or ownership requirements that justify the additional operational complexity.
=======

# Qaryati System Architecture

```mermaid
flowchart TB
    Client["Client / Swagger UI"]

    subgraph API["Express.js REST API"]
        Middleware["Security & Middleware<br/>Helmet / CORS / Rate Limiting / Morgan"]

        subgraph Modules["Application Modules"]
            Auth["Authentication"]
            Villages["Villages"]
            Info["Village Information"]
            Geography["Geography"]
            Weather["Weather"]
            Geocode["Geocoding"]
            Children["Village Resources"]
        end
    end

    Prisma["Prisma ORM"]
    DB[("PostgreSQL Database")]

    Nominatim["Nominatim Geocoding API"]
    OpenMeteo["Open-Meteo Weather API"]

    Client --> Middleware
    Middleware --> Auth
    Middleware --> Villages
    Middleware --> Info
    Middleware --> Geography
    Middleware --> Weather
    Middleware --> Geocode
    Middleware --> Children

    Auth --> Prisma
    Villages --> Prisma
    Info --> Prisma
    Geography --> Prisma
    Weather --> Prisma
    Children --> Prisma

    Geocode --> Nominatim
    Weather --> OpenMeteo

    Prisma --> DB
```
>>>>>>> origin/fix/qaryati-final-audit
