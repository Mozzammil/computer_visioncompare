import base64
import io
import os
import tempfile
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from PIL import Image, ImageChops
from skimage.metrics import structural_similarity

app = FastAPI(
    title="VisionCompare Engine",
    description="Image and sampled-video comparison engine",
    version="1.0.0",
)

MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", "104857600"))
MAX_VIDEO_SECONDS = int(os.getenv("MAX_VIDEO_SECONDS", "300"))


def encode_image(image: Image.Image, fmt: str = "PNG") -> str:
    buffer = io.BytesIO()
    image.save(buffer, format=fmt)
    encoded = base64.b64encode(buffer.getvalue()).decode("ascii")
    return f"data:image/{fmt.lower()};base64,{encoded}"


async def read_upload(upload: UploadFile) -> bytes:
    data = await upload.read()
    if not data:
        raise HTTPException(400, f"{upload.filename or 'File'} is empty")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "File exceeds configured upload limit")
    return data


def open_rgb(data: bytes) -> Image.Image:
    try:
        image = Image.open(io.BytesIO(data))
        image.load()
        return image.convert("RGB")
    except Exception as exc:
        raise HTTPException(415, "Unsupported or invalid image file") from exc


def compare_arrays(a: np.ndarray, b: np.ndarray) -> dict[str, float]:
    a_f = a.astype(np.float64)
    b_f = b.astype(np.float64)
    diff = a_f - b_f
    mae = float(np.mean(np.abs(diff)))
    rmse = float(np.sqrt(np.mean(diff ** 2)))
    mse = float(np.mean(diff ** 2))
    psnr = float("inf") if mse == 0 else float(20 * np.log10(255.0 / np.sqrt(mse)))
    ssim = float(structural_similarity(a, b, channel_axis=2, data_range=255))
    return {
        "mae": round(mae, 4),
        "rmse": round(rmse, 4),
        "psnr": round(psnr, 4) if np.isfinite(psnr) else 99.0,
        "ssim": round(ssim, 6),
    }


@app.get("/health/live")
def liveness() -> dict[str, str]:
    return {"status": "UP", "service": "visioncompare-engine"}


@app.get("/health/ready")
def readiness() -> dict[str, str]:
    return {"status": "READY", "service": "visioncompare-engine"}


@app.post("/v1/compare/images")
async def compare_images(
    reference: UploadFile = File(...),
    candidate: UploadFile = File(...),
) -> dict[str, Any]:
    ref_bytes, cand_bytes = await read_upload(reference), await read_upload(candidate)
    ref_image, cand_image = open_rgb(ref_bytes), open_rgb(cand_bytes)
    original_ref_size, original_cand_size = ref_image.size, cand_image.size
    target_size = (
        max(ref_image.width, cand_image.width),
        max(ref_image.height, cand_image.height),
    )
    resized = original_ref_size != original_cand_size
    if resized:
        ref_image = ref_image.resize(target_size, Image.Resampling.LANCZOS)
        cand_image = cand_image.resize(target_size, Image.Resampling.LANCZOS)

    ref_array = np.asarray(ref_image)
    cand_array = np.asarray(cand_image)
    metrics = compare_arrays(ref_array, cand_array)

    diff_array = np.abs(ref_array.astype(np.int16) - cand_array.astype(np.int16)).astype(np.uint8)
    diff_gray = np.mean(diff_array, axis=2).astype(np.uint8)
    heat = cv2.applyColorMap(diff_gray, cv2.COLORMAP_JET)
    heat_rgb = cv2.cvtColor(heat, cv2.COLOR_BGR2RGB)

    overlay = Image.blend(ref_image, cand_image, 0.5)
    side_by_side = Image.new("RGB", (target_size[0] * 2, target_size[1]))
    side_by_side.paste(ref_image, (0, 0))
    side_by_side.paste(cand_image, (target_size[0], 0))

    return {
        "type": "image",
        "metrics": metrics,
        "metadata": {
            "reference": {"filename": reference.filename, "width": original_ref_size[0], "height": original_ref_size[1]},
            "candidate": {"filename": candidate.filename, "width": original_cand_size[0], "height": original_cand_size[1]},
            "comparisonWidth": target_size[0],
            "comparisonHeight": target_size[1],
            "resizedForComparison": resized,
        },
        "artifacts": {
            "difference": encode_image(Image.fromarray(heat_rgb)),
            "overlay": encode_image(overlay),
            "sideBySide": encode_image(side_by_side),
        },
    }


def read_video_frames(path: str, sample_count: int) -> tuple[list[np.ndarray], dict[str, Any]]:
    capture = cv2.VideoCapture(path)
    if not capture.isOpened():
        raise HTTPException(415, "Unsupported or invalid video file")
    fps = capture.get(cv2.CAP_PROP_FPS) or 0.0
    frame_count = int(capture.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    width = int(capture.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    height = int(capture.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    duration = frame_count / fps if fps > 0 else 0.0
    if duration > MAX_VIDEO_SECONDS:
        capture.release()
        raise HTTPException(413, f"Video exceeds {MAX_VIDEO_SECONDS} second limit")
    if frame_count <= 0:
        capture.release()
        raise HTTPException(415, "Video contains no readable frames")
    indexes = np.linspace(0, max(frame_count - 1, 0), num=min(sample_count, frame_count), dtype=int)
    frames: list[np.ndarray] = []
    for index in indexes:
        capture.set(cv2.CAP_PROP_POS_FRAMES, int(index))
        ok, frame = capture.read()
        if ok:
            frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            frames.append(frame)
    capture.release()
    return frames, {
        "width": width, "height": height, "fps": round(float(fps), 3),
        "frameCount": frame_count, "durationSeconds": round(float(duration), 3),
    }


@app.post("/v1/compare/videos")
async def compare_videos(
    reference: UploadFile = File(...),
    candidate: UploadFile = File(...),
    sample_count: int = 8,
) -> dict[str, Any]:
    if sample_count < 2 or sample_count > 30:
        raise HTTPException(400, "sample_count must be between 2 and 30")
    ref_data, cand_data = await read_upload(reference), await read_upload(candidate)
    temp_paths: list[str] = []
    try:
        for data, suffix in ((ref_data, Path(reference.filename or "reference.mp4").suffix or ".mp4"),
                             (cand_data, Path(candidate.filename or "candidate.mp4").suffix or ".mp4")):
            handle = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
            handle.write(data)
            handle.close()
            temp_paths.append(handle.name)

        ref_frames, ref_meta = read_video_frames(temp_paths[0], sample_count)
        cand_frames, cand_meta = read_video_frames(temp_paths[1], sample_count)
        pair_count = min(len(ref_frames), len(cand_frames))
        if pair_count == 0:
            raise HTTPException(415, "Could not decode comparable video frames")

        frame_results = []
        contact = Image.new("RGB", (320 * 2, 200 * pair_count), "white")
        ssim_values, psnr_values = [], []
        for index in range(pair_count):
            a, b = ref_frames[index], cand_frames[index]
            target = (min(a.shape[1], b.shape[1]), min(a.shape[0], b.shape[0]))
            a_img = Image.fromarray(a).resize(target, Image.Resampling.LANCZOS)
            b_img = Image.fromarray(b).resize(target, Image.Resampling.LANCZOS)
            a_arr, b_arr = np.asarray(a_img), np.asarray(b_img)
            metric = compare_arrays(a_arr, b_arr)
            ssim_values.append(metric["ssim"])
            psnr_values.append(metric["psnr"])
            frame_results.append({"sample": index + 1, **metric})
            thumb_a, thumb_b = a_img.copy(), b_img.copy()
            thumb_a.thumbnail((320, 190))
            thumb_b.thumbnail((320, 190))
            y = index * 200
            contact.paste(thumb_a, (0, y))
            contact.paste(thumb_b, (320, y))

        return {
            "type": "video",
            "metrics": {
                "sampledFrames": pair_count,
                "meanSsim": round(float(np.mean(ssim_values)), 6),
                "meanPsnr": round(float(np.mean(psnr_values)), 4),
            },
            "metadata": {"reference": ref_meta, "candidate": cand_meta},
            "frames": frame_results,
            "artifacts": {"contactSheet": encode_image(contact)},
        }
    finally:
        for path in temp_paths:
            try:
                os.unlink(path)
            except OSError:
                pass
