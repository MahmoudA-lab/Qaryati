# ADR-001 — Modular Monolith with Express

## Status

Implemented.

## Context

Qaryati is a full-stack educational knowledge platform developed by a small student team.

The system manages related capabilities including authentication, village information, historical records, geographic relationships, population statistics, external integrations, and content verification.

The architecture must balance maintainability, security, testability, development efficiency, operational simplicity, and future scalability.

The project does not currently require independently deployed backend services.

## Considered Alternatives

### Traditional Unstructured Monolith

A single application without clearly defined functional boundaries.

Advantages:

- Fast initial setup.
- Simple deployment.
- Minimal infrastructure.

Disadvantages:

- Increased coupling.
- Difficult maintenance as functionality grows.
- Greater risk of duplicated logic.
- Less predictable ownership of responsibilities.

### Modular Monolith

A single deployed backend organized into cohesive functional modules.

Advantages:

- Clearer separation of responsibilities.
- Simple deployment.
- Shared application infrastructure.
- Efficient relational transactions.
- Straightforward local development and testing.
- Lower coordination overhead.

Disadvantages:

- Modules share process resources.
- Modules are deployed together.
- Architectural boundaries require ongoing review.

### Microservices

Independent services communicating through network interfaces.

Advantages:

- Independent deployment.
- Independent scaling.
- Potential fault isolation.
- Independent service ownership.

Disadvantages:

- Greater deployment and monitoring complexity.
- Additional network communication.
- Distributed consistency challenges.
- Increased operational and coordination overhead.
- Higher development cost for the current team size.

## Decision

Use a modular monolith implemented with Node.js and Express.js.

Deploy the backend as one application while organizing related behavior into functional modules.

React and TypeScript provide the presentation layer, while PostgreSQL provides relational persistence through Prisma.

Shared middleware implements security, request tracing, logging, validation support, rate limiting, and error handling.

## Rationale

The modular monolith provides an appropriate balance between architectural structure and implementation complexity.

Village records and their related historical, demographic, and geographic resources have closely connected data requirements.

Using one backend and one relational database simplifies consistent transactions and audit logging.

The chosen architecture supports the current team size and academic project scope without introducing unnecessary distributed-system complexity.

## Module Boundaries

The backend contains modules for:

- Authentication.
- Village management.
- Nested village resources.
- Geographic relationships.
- Village-information lookup.
- Geocoding.
- Weather.

Shared infrastructure supports database access, authentication, request validation, security, and operational logging.

The system architecture is documented in [architecture.md](architecture.md).

## Consequences

### Positive

- Simplified Docker deployment.
- Clearer functional ownership.
- Reduced infrastructure overhead.
- Easier debugging and automated testing.
- Efficient database transactions.
- Shared security and operational controls.

### Negative

- Modules are deployed and scaled together.
- Resource-intensive workloads may affect other modules.
- Module boundaries are maintained through source organization and review rather than separate deployment units.
- Horizontal scaling requires additional coordination for shared operational state.

## Validation

Local verification on 5 December 2026 demonstrated that the architecture supports:

- A functioning React frontend and Express backend.
- Healthy PostgreSQL persistence.
- Automated regression testing.
- External-service integration.
- Configurable security middleware.
- Read and authenticated write performance scenarios.

All eight automated test suites, containing 110 tests, passed after the final rate-limiting changes.

These results support the suitability of the architecture for the evaluated workload, but do not establish production scalability.

## Revisit Conditions

Consider extracting a module into an independent service when evidence demonstrates:

- Independent scaling requirements.
- Significant fault-isolation needs.
- Independent deployment requirements.
- Sustained resource contention.
- Separate ownership that justifies additional complexity.

Architectural evolution should be based on measured requirements rather than adopting distributed services prematurely.