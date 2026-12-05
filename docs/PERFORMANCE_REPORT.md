# Qaryati Performance Evaluation Report

## 1. Executive Summary

Performance evaluation was conducted on 5 December 2026 using Grafana k6.

The objective was to measure read and authenticated write workloads, identify an operational bottleneck, implement an evidence-based improvement, and verify that the changes preserved application correctness and authentication protection.

The initial read workload revealed excessive HTTP 429 responses caused by the original global rate-limiting configuration.

After introducing configurable rate limits, stricter login protection, structured rate-limit errors, and improved request logging, the final read workload completed without rejected requests.

The authenticated write workload also passed all configured thresholds.

## 2. Test Environment

| Component | Configuration |
| --- | --- |
| Host Environment | Windows / PowerShell |
| Container Platform | Docker Desktop |
| Orchestration | Docker Compose |
| Backend | Node.js / Express |
| Database | PostgreSQL 15 |
| ORM | Prisma |
| Load Testing | Grafana k6 through Docker |
| API Host Port | 8000 |
| PostgreSQL Host Port | 5433 |
| Frontend Host Port | 3000 |
| Test Date | 5 December 2026 |

Tests were executed against a local educational deployment.

The k6 container communicated with the API through `host.docker.internal`.

Hardware specifications and detailed CPU and memory measurements were not recorded.

## 3. Test Methodology

Two workloads were evaluated.

### Read Scenario

| Parameter | Configuration |
| --- | --- |
| Script | `performance/read.js` |
| Method | GET |
| Endpoint | `/api/v1/villages` |
| Virtual Users | 10 |
| Duration | 30 seconds |
| Iteration Sleep | 1 second |
| Authentication | Not required |
| Expected Status | HTTP 200 |

### Write Scenario

| Parameter | Configuration |
| --- | --- |
| Script | `performance/write.js` |
| Method | POST |
| Endpoint | `/api/v1/villages` |
| Virtual Users | 2 |
| Duration | 30 seconds |
| Iteration Sleep | 1 second |
| Authentication | Administrator JWT |
| Expected Status | HTTP 201 |

The write script creates unique test village records using slugs beginning with `load-`.

### Acceptance Thresholds

Both scripts define:

- P95 response latency below 1000 milliseconds.
- HTTP request failure rate below 5 percent.

### Collected Metrics

- Average response time.
- Median response time.
- P90 latency.
- P95 latency.
- Maximum response time.
- Request throughput.
- Successful request throughput.
- Request failure rate.
- HTTP status checks.
- Completed iterations.

## 4. Initial Read Test

The first read test completed 300 requests.

| Metric | Initial Result |
| --- | ---: |
| Total Requests | 300 |
| Successful Requests | 199 |
| Failed Requests | 101 |
| Average Latency | 10.80 ms |
| P95 Latency | 18.09 ms |
| Total Throughput | 9.8809 req/s |
| Error Rate | 33.66% |

The latency threshold passed.

The failure-rate threshold did not pass.

The result suggested that request admission, rather than response latency alone, required investigation.

## 5. Root Cause Analysis

The original Express configuration applied a single global rate limiter:

```javascript
app.use(rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  standardHeaders: 'draft-7',
  legacyHeaders: false
}));
```

The read test generated 300 requests over 30 seconds.

Requests originated through the same local Docker networking path and exhausted the available per-client request allowance.

A controlled confirmation test was performed after restarting the API to reset the in-memory limiter state.

HTTP debugging identified exactly 100 HTTP 429 responses.

Response headers confirmed:

```text
RateLimit-Policy: 200;w=900
RateLimit: limit=200, remaining=0
```

The confirmed cause was the fixed global rate-limiting policy.

The evidence did not establish PostgreSQL or CPU saturation as the underlying problem.

### Observability Limitation

Morgan logging originally executed after rate limiting.

Consequently, rejected HTTP 429 requests did not reach the logging middleware.

This reduced visibility into throttled requests and required client-side HTTP debugging during the investigation.

## 6. Engineering Improvement

The following changes were implemented:

1. Replaced the hard-coded request limit with environment-based configuration.
2. Increased the default general limit from 200 to 600 requests per 15 minutes.
3. Introduced an additional login limit of 20 requests per 15 minutes.
4. Moved request logging before rate limiting.
5. Implemented structured HTTP 429 JSON responses with request identifiers.
6. Exposed the configuration through Docker Compose and `.env.example`.

### Revised Configuration

```ini
RATE_LIMIT_MAX=600
AUTH_RATE_LIMIT_MAX=20
```

The values were selected to accommodate the measured 300-request read workload with additional headroom while providing stricter protection for authentication attempts.

The change improves request admission and operational visibility.

It is not presented as an optimization of PostgreSQL query execution.

The defaults should be reassessed for production deployment.

## 7. Read Performance Before and After

The controlled confirmation baseline and final read test both used:

- Ten virtual users.
- Thirty-second duration.
- Three hundred requests.
- HTTP debugging.
- The same database contents.
- Reset in-memory rate-limiter state before execution.

The database contained three original village records and sixty performance-test records at the start of both read experiments.

The public endpoint continued to apply publication visibility rules.

| Metric | Before | After |
| --- | ---: | ---: |
| Virtual Users | 10 | 10 |
| Duration | 30 s | 30 s |
| Total Requests | 300 | 300 |
| Successful Requests | 200 | 300 |
| Failed Requests | 100 | 0 |
| HTTP 429 Responses | 100 | 0 |
| Success Rate | 66.67% | 100.00% |
| Error Rate | 33.33% | 0.00% |
| Average Latency | 14.78 ms | 19.21 ms |
| Minimum Latency | 1.01 ms | 7.27 ms |
| Median Latency | 11.20 ms | 14.88 ms |
| P90 Latency | 17.00 ms | 18.09 ms |
| P95 Latency | 19.22 ms | 25.10 ms |
| Maximum Latency | 177.51 ms | 143.09 ms |
| Successful Requests Average | 20.65 ms | 19.21 ms |
| Successful Requests P95 | 28.89 ms | 25.10 ms |
| Total Throughput | 9.8432 req/s | 9.8005 req/s |
| Successful Throughput | 6.5621 req/s | 9.8005 req/s |
| Interrupted Iterations | 0 | 0 |

### Threshold Evaluation

| Threshold | Before | After |
| --- | --- | --- |
| P95 below 1000 ms | PASS | PASS |
| Error rate below 5% | FAIL | PASS |

### Measured Improvement

- HTTP 429 responses decreased from 100 to zero.
- Failed requests decreased by 100 percent.
- Successful requests increased by 50 percent.
- Successful throughput increased by approximately 49.3 percent.
- Successful-request P95 latency was approximately 13.1 percent lower in the final run.

The overall average and P95 latency increased because requests previously rejected early were processed successfully.

The successful-request latency reduction is an observed difference rather than proof of improved database execution speed.

The primary confirmed improvement is increased successful request admission.

## 8. Authenticated Write Performance

The write scenario created village records using a valid administrator JWT.

| Metric | Before | After |
| --- | ---: | ---: |
| Virtual Users | 2 | 2 |
| Duration | 30 s | 30 s |
| Total Requests | 60 | 60 |
| Successful Requests | 60 | 60 |
| Failed Requests | 0 | 0 |
| Error Rate | 0.00% | 0.00% |
| Average Latency | 13.79 ms | 12.02 ms |
| Minimum Latency | 9.67 ms | 9.38 ms |
| Median Latency | 11.73 ms | 11.36 ms |
| P90 Latency | 17.13 ms | 13.26 ms |
| P95 Latency | 31.05 ms | 14.72 ms |
| Maximum Latency | 38.01 ms | 28.82 ms |
| Throughput | 1.9707 req/s | 1.9745 req/s |
| Interrupted Iterations | 0 | 0 |

Both valid-authentication write experiments passed all thresholds.

The final run observed:

- Approximately 12.8 percent lower average latency.
- Approximately 52.6 percent lower P95 latency.
- No failed authenticated write requests.

These differences cannot be attributed solely to the rate-limiting change because the tests were not repeated under identical database and runtime conditions.

### Authentication Setup Incident

An intermediate write run returned 60 failed requests following a token setup problem.

The run was not used as the valid-authentication comparison.

The token setup was corrected and the subsequent run completed successfully.

This incident is distinguished from the final authenticated performance results. The exact HTTP failure status was not retained in the supplied intermediate summary.

## 9. Authentication Rate-Limiting Verification

Twenty-five login requests were submitted with a syntactically valid JSON body and invalid credentials.

| Attempts | Result |
| --- | --- |
| 1 through 20 | HTTP 401 |
| 21 through 25 | HTTP 429 |

The stricter login policy worked as configured.

Morgan logs recorded all five rejected login attempts with correlation identifiers.

An earlier malformed-request attempt returned HTTP 400 before reaching the limiter. The corrected JSON request method produced the expected security-test result.

The test confirms per-client login throttling in the local single-instance environment. It does not establish protection against all distributed authentication attacks.

## 10. Automated Regression Testing

The automated suite was executed after the source and configuration changes.

```text
Test Suites: 8 passed, 8 total
Tests:       110 passed, 110 total
Snapshots:   0 total
Time:        3.901 s
```

No existing automated tests failed following the optimization.

The security behavior was additionally verified through the manual HTTP scenario described above.

## 11. Deployment Verification

Docker verification confirmed:

- Successful backend image build.
- Running API container.
- Running frontend container.
- Healthy PostgreSQL container.
- Two applied database migrations with none pending.
- HTTP 200 from `/health`.
- Active general rate limit of 600 requests.

The final health response was:

```json
{
  "status": "ok",
  "version": "v1"
}
```

The health endpoint verifies application responsiveness but is not a comprehensive database readiness probe.

## 12. Test Data Management

The two successful write experiments created 120 performance-test villages.

Before cleanup:

| Record Type | Count |
| --- | ---: |
| Original Villages | 3 |
| Performance-Test Villages | 120 |
| Total Villages | 123 |

A PostgreSQL backup was created before cleanup.

Backup size: 139790 bytes.

The backup was stored outside the repository and was not intended for source control.

Cleanup was performed in a database transaction.

Only records matching the performance-test slug prefix and test village name were selected.

Associated test audit records were removed before deleting the selected village records.

Results:

| Operation | Result |
| --- | ---: |
| Deleted Test Audit Records | 120 |
| Deleted Test Villages | 120 |
| Remaining Test Villages | 0 |
| Remaining Test Audit Records | 0 |
| Remaining Original Villages | 3 |

The transaction was committed after verification.

The original villages were preserved with their existing publication states:

| Village | Slug | Status |
| --- | --- | --- |
| Awarta | awarta | PUBLISHED |
| Beita | beita | DRAFT |
| Odala | odala | PUBLISHED |

## 13. Reproduction Instructions

### Start the Stack

```powershell
docker compose up -d --build
```

Verify service readiness:

```powershell
curl.exe http://localhost:8000/health
```

### Run the Read Scenario

```powershell
docker run --rm -v "${PWD}/performance:/scripts" -e BASE_URL=http://host.docker.internal:8000 grafana/k6 run /scripts/read.js
```

### Run the Read Scenario with HTTP Debugging

```powershell
docker run --rm -v "${PWD}/performance:/scripts" -e BASE_URL=http://host.docker.internal:8000 grafana/k6 run --http-debug /scripts/read.js
```

### Run the Write Scenario

Use an isolated test database.

Obtain a valid administrator JWT locally.

```powershell
$env:TOKEN = Read-Host "Enter JWT Token"
```

```powershell
docker run --rm -v "${PWD}/performance:/scripts" -e BASE_URL=http://host.docker.internal:8000 -e TOKEN grafana/k6 run /scripts/write.js
```

Remove the temporary environment variable:

```powershell
Remove-Item Env:TOKEN
```

Do not commit JWTs, credentials, database backups, or authenticated HTTP debugging output.

## 14. Limitations and Future Improvements

The evaluation has the following limitations:

- Local deployment rather than production infrastructure.
- Small database and limited public village dataset.
- Short thirty-second test scenarios.
- Limited concurrency.
- One-second sleeps between iterations.
- Limited number of controlled repeated runs.
- No CPU, memory, or database query-plan profiling.
- Different initial database sizes for write experiments.
- Single-instance in-memory rate-limiting state.

The reported throughput is workload-dependent and does not represent maximum system capacity.

Future evaluation should include:

- Larger representative datasets.
- Multiple repeated experiments.
- Sustained-load and stress scenarios.
- Database query-plan analysis.
- Resource utilization monitoring.
- Shared rate-limiting storage for distributed deployment.
- Reverse-proxy configuration validation.
- Automated security regression tests for throttling.

## 15. Conclusion

The performance evaluation identified a measurable operational constraint in the original request-limiting configuration.

An evidence-based change eliminated HTTP 429 failures under the evaluated read workload while introducing stricter login protection and improving request observability.

The final read scenario achieved 300 successful requests out of 300, and the final authenticated write scenario achieved 60 successful requests out of 60.

All 110 existing automated tests passed.

The results demonstrate successful request-admission optimization and preserved application correctness within the tested educational environment.