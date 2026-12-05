# ADR-003 — Isolate External Geocoding

## Status
Implemented in the current source (team approval status not recorded)

## Context
Qaryati provides geocoding functionality by sending a location query to an external provider and returning a normalized place name and coordinates.

Calling the provider directly from route handlers would couple the API routes to the provider's request format, response format, and failure behavior. External requests can also fail or take too long to respond.

## Decision
Isolate external geocoding behind one **geocoding adapter**.

The adapter is responsible for communicating with the geocoding provider (Nominatim), normalizing the result, applying timeout and failure handling, and using a cache to avoid unnecessary repeated provider requests.

The API route should use the adapter rather than implement provider-specific behavior itself.

## Geocoding flow diagram

```mermaid
flowchart TB
    A["Client"]
    B["Geocoding API route"]
    C["Geocoding adapter"]
    D{"Cached result available?"}
    E["Return cached result"]
    F["Request Nominatim"]
    G{"Provider request successful?"}
    H["Normalize result"]
    I["Store result in cache"]
    J["Return display name and coordinates"]
    K["Handle timeout or provider failure"]
    L["Return controlled API error"]

    A --> B
    B --> C
    C --> D
    D -->|"Yes"| E
    E --> J
    D -->|"No"| F
    F --> G
    G -->|"Yes"| H
    H --> I
    I --> J
    G -->|"No"| K
    K --> L
```

## Consequences

### Benefits
- Route handlers remain independent of provider-specific details.
- Provider failures and timeouts can be handled consistently.
- Caching can reduce repeated external requests.
- A provider can be replaced behind the adapter with less impact on the rest of the application.

### Trade-offs and limitations
- An in-memory cache is local to one API process and is not shared between replicas.
- Per-instance rate limiting does not provide a global limit across multiple replicas.
- A public Nominatim deployment must comply with its usage policy. Production use should reassess provider suitability and use shared rate limiting or another provider arrangement where required.

## Revisit this decision when
Before production deployment with multiple API replicas, reassess the cache and rate-limiting strategy. Consider a shared cache and distributed limiter, or a geocoding provider/service arrangement appropriate for the expected traffic and provider policy.
