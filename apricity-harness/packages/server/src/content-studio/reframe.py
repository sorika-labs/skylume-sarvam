"""Lightweight CPU face-tracking & 2-speaker podcast split framing helper.

Uses OpenCV's built-in Haar cascade (already bundled in cv2 — zero model downloads,
zero GPU usage, runs in ~1s on a normal laptop).

Outputs JSON:
  {
    "resolvedMode": "track" | "split" | "center",
    "frameWidth": int,
    "frameHeight": int,
    "faceCount": int,
    "trackCenterX": float,      # 0..1 normalized horizontal focus for single-speaker crop
    "splitCentersX": [float, float] | null   # [left, right] centers for top/bottom podcast split
  }
"""
import json
import sys
import cv2
import numpy as np


def dedupe_boxes(boxes, iou_thresh=0.35):
    if not boxes:
        return []
    boxes = sorted(boxes, key=lambda b: b[2] * b[3], reverse=True)
    kept = []
    for (x, y, w, h) in boxes:
        cx, cy = x + w / 2.0, y + h / 2.0
        duplicate = False
        for (kx, ky, kw, kh) in kept:
            kcx, kcy = kx + kw / 2.0, ky + kh / 2.0
            dist = ((cx - kcx) ** 2 + (cy - kcy) ** 2) ** 0.5
            if dist < max(w, kw) * 0.6:
                duplicate = True
                break
        if not duplicate:
            kept.append((int(x), int(y), int(w), int(h)))
    return kept


def analyze_video(video_path: str, requested_mode: str = "auto", samples: int = 6):
    cap = cv2.VideoCapture(video_path)
    if not cap.isOpened():
        return {"resolvedMode": "center", "frameWidth": 1280, "frameHeight": 720, "faceCount": 0, "trackCenterX": 0.5, "splitCentersX": None}

    frame_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 1280)
    frame_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 720)
    total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)

    cascade_ctor = getattr(cv2, "CascadeClassifier", None)
    cascade_root = getattr(getattr(cv2, "data", None), "haarcascades", "")
    cascade_path = cascade_root + "haarcascade_frontalface_default.xml" if cascade_root else ""
    if cascade_ctor is None or not cascade_path:
        cap.release()
        return {
            "resolvedMode": "split" if requested_mode == "split" else "center",
            "frameWidth": frame_w,
            "frameHeight": frame_h,
            "faceCount": 0,
            "trackCenterX": 0.5,
            "splitCentersX": [0.28, 0.72],
        }
    detector = cascade_ctor(cascade_path)
    if detector.empty():
        cap.release()
        return {
            "resolvedMode": "split" if requested_mode == "split" else "center",
            "frameWidth": frame_w,
            "frameHeight": frame_h,
            "faceCount": 0,
            "trackCenterX": 0.5,
            "splitCentersX": [0.28, 0.72],
        }

    indices = np.linspace(0, max(0, total_frames - 1), num=max(3, min(samples, total_frames or 3)), dtype=int)
    single_centers = []
    left_centers = []
    right_centers = []
    dual_hits = 0
    seen_frames = 0

    scale = 360.0 / float(frame_w) if frame_w > 360 else 1.0
    min_face = max(20, int(frame_w * scale * 0.06))

    for idx in indices:
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
        ok, frame = cap.read()
        if not ok or frame is None:
            continue
        seen_frames += 1
        small = cv2.resize(frame, (int(frame_w * scale), int(frame_h * scale))) if scale < 1.0 else frame
        gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        raw_boxes = detector.detectMultiScale(gray, scaleFactor=1.18, minNeighbors=4, minSize=(min_face, min_face))
        boxes = dedupe_boxes(list(raw_boxes)) if len(raw_boxes) > 0 else []
        boxes = [b for b in boxes if b[2] >= small.shape[1] * 0.06]

        if len(boxes) >= 2:
            boxes_lr = sorted(boxes[:2], key=lambda b: b[0])
            c_left = (boxes_lr[0][0] + boxes_lr[0][2] / 2.0) / small.shape[1]
            c_right = (boxes_lr[1][0] + boxes_lr[1][2] / 2.0) / small.shape[1]
            if (c_right - c_left) >= 0.20:
                dual_hits += 1
                left_centers.append(c_left)
                right_centers.append(c_right)
                continue

        if len(boxes) >= 1:
            biggest = max(boxes, key=lambda b: b[2] * b[3])
            single_centers.append((biggest[0] + biggest[2] / 2.0) / small.shape[1])

    cap.release()

    has_dual = seen_frames > 0 and (dual_hits / float(seen_frames)) >= 0.25 and len(left_centers) >= 2
    track_x = float(np.median(single_centers)) if single_centers else (
        float(np.median(left_centers + right_centers)) if (left_centers or right_centers) else 0.5
    )
    split_pair = (
        [float(np.median(left_centers)), float(np.median(right_centers))]
        if has_dual
        else [0.28, 0.72]
    )

    if requested_mode == "center":
        resolved = "center"
    elif requested_mode == "split":
        resolved = "split"
    elif requested_mode == "track":
        resolved = "track" if (single_centers or left_centers) else "center"
    else:  # auto
        if has_dual:
            resolved = "split"
        elif single_centers:
            resolved = "track"
        else:
            resolved = "center"

    return {
        "resolvedMode": resolved,
        "frameWidth": frame_w,
        "frameHeight": frame_h,
        "faceCount": 2 if has_dual else (1 if single_centers else 0),
        "trackCenterX": round(max(0.15, min(0.85, track_x)), 4),
        "splitCentersX": [round(max(0.12, min(0.45, split_pair[0])), 4), round(max(0.55, min(0.88, split_pair[1])), 4)],
    }


if __name__ == "__main__":
    path = sys.argv[1]
    mode = sys.argv[2] if len(sys.argv) > 2 else "auto"
    print(json.dumps(analyze_video(path, mode)))
