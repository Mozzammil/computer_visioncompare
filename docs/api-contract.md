# API contract

All gateway routes are prefixed with `/api/v1`.

| Method | Route | Purpose |
|---|---|---|
| GET | `/health/live` | Process liveness |
| GET | `/health/ready` | Basic readiness |
| POST | `/comparisons/images` | Compare two images |
| POST | `/comparisons/videos` | Compare two videos |

Comparison endpoints accept multipart fields `reference` and `candidate`.

Responses include:
- `type`
- `metrics`
- `metadata`
- `artifacts` (base64 data URLs)
- `frames` for video comparisons

Every response receives an `x-request-id` header. Pino logs the same ID.
