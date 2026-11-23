# ADR-003 — Isolate external geocoding
Status: proposed. One adapter provides geocoding and handles failure with timeouts and cache. Trade-off: in-memory cache not shared across replicas; public Nominatim requires strict usage-policy compliance. For production use per-instance rate limiting is insufficient across replicas; replace provider or use shared limiter.
