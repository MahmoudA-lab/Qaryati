# ADR-004 — Configurable Rate Limiting and Request Observability

## Status

Implemented and verified on 5 December 2026.

## Context

Qaryati originally applied a global rate limit of 200 requests per client during a fifteen-minute window.

The policy was hard-coded and applied uniformly to general requests and authentication operations.

During performance testing, a read-heavy workload generated 300 requests using ten virtual users over thirty seconds.

The controlled baseline produced 100 HTTP 429 responses and a 33.33 percent failure rate.

HTTP debugging confirmed that the original rate-limiting allowance had been exhausted.

Request logging was positioned after rate limiting, preventing rejected requests from appearing in the normal Morgan logs.

## Considered Alternatives

### Keep the Existing Policy

Maintain the fixed global limit of 200 requests per fifteen minutes.

Advantages:

- No implementation changes.
- Conservative per-client request allowance.

Disadvantages:

- Continued rejection of the evaluated workload.
- No distinction between authentication and general requests.
- Limited configuration flexibility.
- Reduced visibility into rejected requests.

### Disable Rate Limiting

Remove request throttling.

Advantages:

- Removes throttling-related test failures.

Disadvantages:

- Removes an existing abuse-protection mechanism.
- Increases exposure to excessive requests.
- Provides no dedicated authentication protection.
- Does not represent an appropriate security-aware engineering solution.

This alternative was rejected.

### Configurable General Limit with Additional Login Protection

Provide configurable general and login-specific limits while preserving request throttling.

Advantages:

- Supports different deployment requirements.
- Allows greater request admission for the evaluated workload.
- Provides stricter protection for authentication requests.
- Improves observability when combined with revised logging.

Disadvantages:

- Higher general allowance may increase exposure to excessive requests.
- Requires configuration and monitoring.
- Shared client IP addresses may still encounter limits.
- In-memory counters are instance-local.

## Decision

Implement configurable general rate limiting with an additional stricter limiter for login requests.

The default configuration is:

```ini
RATE_LIMIT_MAX=600
AUTH_RATE_LIMIT_MAX=20
```

Both policies use a fifteen-minute window.

Login requests pass through the general limiter and the additional login limiter.

Environment values are parsed as positive integers, with default values used when the supplied configuration is invalid.

Move Morgan request logging before rate limiting to preserve observability of rejected requests.

Return structured JSON responses containing an error code, a message, and a request identifier when the request limit is exceeded.

## Rationale

The measured baseline established that the original request limit was insufficient for the evaluated workload.

A general limit of 600 provides headroom above the 300-request scenario.

A stricter login limit of 20 provides more restrictive authentication throttling than the previous shared policy.

The selected values are configuration defaults for the current educational deployment, not universal production recommendations.

The change preserves request throttling while addressing the observed admission constraint.

## Implementation Scope

The change affects:

- `src/app.js`
- `docker-compose.yml`
- `.env.example`

The implementation does not modify:

- Database schema.
- Village domain logic.
- JWT authorization rules.
- Frontend architecture.
- Existing REST endpoint paths.

## Verification

### Read Workload

| Metric | Before | After |
| --- | ---: | ---: |
| Total Requests | 300 | 300 |
| Successful Requests | 200 | 300 |
| HTTP 429 | 100 | 0 |
| Error Rate | 33.33% | 0.00% |
| Successful Throughput | 6.56 req/s | 9.80 req/s |

### Write Workload

The final authenticated write test completed 60 successful village creations with zero failed requests.

### Login Protection

The first twenty invalid login requests returned HTTP 401.

Attempts 21 through 25 returned HTTP 429.

All five rejected requests were recorded by Morgan with request identifiers.

### Regression Testing

All 110 existing automated tests passed across eight test suites.

## Consequences

### Positive

- Increased successful request admission under the measured workload.
- Configurable deployment policy.
- Additional authentication throttling.
- Structured rate-limit errors.
- Improved logging and request traceability.
- Preserved existing application behavior under regression testing.

### Negative

- A higher general limit admits more requests per client.
- Login users sharing an IP address may reach the same allowance.
- Rate-limiting counters reset on process restart.
- Multiple API instances do not automatically share counters.
- Malformed JSON rejected before rate limiting is not counted by these limiters.

## Future Considerations

Revisit this decision when deploying behind a production reverse proxy or operating multiple backend instances.

Potential improvements include:

- Correctly scoped trusted proxy configuration.
- Distributed rate-limiting storage.
- Endpoint-specific policies.
- Additional protection for expensive requests.
- Provider-wide external API throttling.
- Automated rate-limiting regression tests.
- Sustained-load performance evaluation.
- Earlier protection for malformed or oversized requests.

Configuration values should be selected using representative workloads, threat analysis, and operational monitoring.

## Related Documentation

- [System Architecture](architecture.md)
- [Performance Evaluation Report](PERFORMANCE_REPORT.md)
- [ADR-001: Modular Monolith](ADR-001-architecture.md)