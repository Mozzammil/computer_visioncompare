# VisionCompare

A local, full-stack image and video comparison platform.

## What is included

- **API gateway:** NestJS + TypeScript, Swagger, validation, Pino structured logging, request IDs, health checks, upload limits.
- **Vision engine:** Python + FastAPI, Pillow, OpenCV and scikit-image.
- **Web UI:** React + Vite + TypeScript. Upload two images or videos and inspect comparison metrics and generated artifacts.
- **Docker Compose:** Runs the API, vision engine and web UI locally.

## Current capabilities

### Images
- Pixel-level absolute difference image
- Side-by-side comparison image
- Alpha overlay
- Mean absolute error (MAE)
- Root mean square error (RMSE)
- Peak signal-to-noise ratio (PSNR)
- Structural similarity (SSIM)
- Dimension and format metadata

Images are normalized to a common size for pixel comparisons. The response reports whether resizing was required.

### Videos
- Video metadata (duration, dimensions, FPS, frame count)
- Uniform frame sampling
- Per-sample frame SSIM and PSNR
- Mean frame similarity
- Contact sheet artifact

Video comparison is a sampled-frame comparison, not a semantic or motion-understanding model.

## Requirements

- Docker Desktop with Docker Compose **or**
- Node.js 20+ and Python 3.11+

## Run with Docker (recommended)

From the repository root:

```bash
docker compose up --build
```

Then open:

- Web UI: http://localhost:5173
- API Swagger: http://localhost:3000/api/docs
- API liveness: http://localhost:3000/api/v1/health/live
- Vision engine docs: http://localhost:8000/docs

Stop:

```bash
docker compose down
```

## Run without Docker

### 1. Vision engine

```bash
cd services/vision-engine
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# macOS/Linux:
# source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### 2. API gateway

In another terminal:

```bash
cd services/api-gateway
npm install
Copy-Item .env.example .env   # PowerShell; skip if .env already exists
npm run start:dev
```

### 3. Web UI

In another terminal:

```bash
cd apps/web
npm install
Copy-Item .env.example .env   # PowerShell
npm run dev -- --host 0.0.0.0
```

## API

### Compare images

`POST /api/v1/comparisons/images`

Multipart form fields:
- `reference`: reference image
- `candidate`: candidate image

### Compare videos

`POST /api/v1/comparisons/videos`

Multipart form fields:
- `reference`: reference video
- `candidate`: candidate video
- `sampleCount` (optional): number of uniformly sampled frames, default 8, max 30

Both endpoints return JSON metrics and base64-encoded artifact data URLs. The browser UI renders the artifacts directly.

## Configuration

See each service's `.env.example`. The gateway uses `VISION_ENGINE_URL` to call the Python service.

## Notes and limitations

- This is a complete runnable MVP foundation, not a claim of enterprise certification.
- Uploads are processed synchronously and held in memory for the request. For large files or production workloads, move to object storage and a durable job queue.
- No files are persisted by default.
- Video codecs depend on the OpenCV wheel and source video codec.
- SSIM measures structural similarity, not semantic equivalence.
- Authentication, multi-tenant authorization, billing, retention policies, and distributed job processing are not enabled.
