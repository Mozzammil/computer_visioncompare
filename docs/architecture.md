# Architecture

```text
Browser (React)
    |
    | multipart upload
    v
NestJS API Gateway :3000
    |-- request IDs + Pino structured logs
    |-- validation, Swagger, upload limits
    |
    | multipart HTTP
    v
Python Vision Engine :8000
    |-- Pillow / NumPy / OpenCV / scikit-image
    |-- image metrics + artifacts
    |-- sampled video frames + contact sheet
    v
JSON metrics + base64 artifacts
    |
    v
Browser results workspace
```

## Why split the services?

The gateway owns API contracts, request lifecycle, validation and future authentication. The Python service owns numerical image/video processing and can be scaled independently.

## Production evolution

1. Replace in-memory upload buffering with object storage.
2. Add a durable queue and asynchronous job resources (`POST -> 202 + jobId`, `GET job`).
3. Persist job metadata and artifact references in PostgreSQL.
4. Add Redis-backed scheduling, retries, cancellation and concurrency limits.
5. Add authentication, quotas, tenant isolation, audit events and retention policies.
6. Export OpenTelemetry traces/metrics and configure alerting.
