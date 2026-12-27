"""MediaPipe hand landmark tracker supporting both Tasks API and legacy Solutions API."""

from __future__ import annotations

import logging
import shutil
import time
import urllib.request
from pathlib import Path
from typing import Dict, List, Optional

import cv2
import mediapipe as mp
import numpy as np

import config

logger = logging.getLogger("gestureverse.tracker")


def download_hand_landmarker_model(
    target_path: Path = config.DEFAULT_MODEL_PATH,
    url: str = config.HAND_LANDMARKER_MODEL_URL,
) -> Path:
    """Download the official MediaPipe HandLandmarker model if not already present."""
    target_path = Path(target_path)
    if target_path.exists() and target_path.stat().st_size > 1_000_000:
        return target_path

    target_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path = target_path.with_suffix(".task.part")
    logger.info("Downloading MediaPipe hand_landmarker.task model...")
    print(f"[GestureVerse] Downloading hand landmarker model to {target_path} ...")
    try:
        with urllib.request.urlopen(url, timeout=60) as response, open(
            tmp_path, "wb"
        ) as out_file:
            shutil.copyfileobj(response, out_file)
        if tmp_path.stat().st_size < 1_000_000:
            raise RuntimeError("Downloaded model file appears incomplete or corrupt.")
        tmp_path.replace(target_path)
        print("[GestureVerse] Model downloaded successfully.")
        return target_path
    except Exception as exc:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise RuntimeError(
            f"Failed to download MediaPipe hand_landmarker.task from {url}: {exc}\n"
            f"You can download it manually and place it at: {target_path}"
        ) from exc


class HandTracker:
    """Unified MediaPipe tracker detecting up to 2 hands with 21 landmarks each."""

    def __init__(
        self,
        max_num_hands: int = config.MAX_NUM_HANDS,
        min_detection_confidence: float = config.MIN_DETECTION_CONFIDENCE,
        min_presence_confidence: float = config.MIN_PRESENCE_CONFIDENCE,
        min_tracking_confidence: float = config.MIN_TRACKING_CONFIDENCE,
        model_path: Optional[Path] = None,
    ) -> None:
        self.max_num_hands = max_num_hands
        self.min_detection_confidence = min_detection_confidence
        self.min_presence_confidence = min_presence_confidence
        self.min_tracking_confidence = min_tracking_confidence
        self.model_path = Path(model_path) if model_path else config.DEFAULT_MODEL_PATH

        self._mode: str = ""
        self._landmarker = None
        self._solutions_hands = None
        self._last_timestamp_ms: int = 0

        self._init_backend()

    @property
    def backend_name(self) -> str:
        return self._mode

    def _init_backend(self) -> None:
        # Prefer modern Tasks API (required for MediaPipe >= 0.10.30)
        if hasattr(mp, "tasks") and hasattr(mp.tasks, "vision"):
            try:
                from mediapipe.tasks.python import BaseOptions
                from mediapipe.tasks.python import vision

                resolved_model = download_hand_landmarker_model(self.model_path)
                options = vision.HandLandmarkerOptions(
                    base_options=BaseOptions(model_asset_path=str(resolved_model)),
                    running_mode=vision.RunningMode.VIDEO,
                    num_hands=self.max_num_hands,
                    min_hand_detection_confidence=self.min_detection_confidence,
                    min_hand_presence_confidence=self.min_presence_confidence,
                    min_tracking_confidence=self.min_tracking_confidence,
                )
                self._landmarker = vision.HandLandmarker.create_from_options(options)
                self._mode = "tasks"
                logger.info("Initialized MediaPipe Tasks HandLandmarker (%s)", mp.__version__)
                return
            except Exception as exc:
                logger.warning("Tasks API init failed (%s); checking legacy API.", exc)
                if not hasattr(mp, "solutions"):
                    raise

        # Legacy MediaPipe Solutions fallback
        if hasattr(mp, "solutions") and hasattr(mp.solutions, "hands"):
            self._solutions_hands = mp.solutions.hands.Hands(
                static_image_mode=False,
                max_num_hands=self.max_num_hands,
                min_detection_confidence=self.min_detection_confidence,
                min_tracking_confidence=self.min_tracking_confidence,
            )
            self._mode = "solutions"
            logger.info("Initialized legacy MediaPipe Solutions Hands (%s)", mp.__version__)
            return

        raise RuntimeError(
            "No compatible MediaPipe hand tracking API found. "
            "Ensure mediapipe>=0.10.14 is installed."
        )

    def detect(self, bgr_frame: np.ndarray) -> List[Dict]:
        """Run hand landmark detection on a BGR OpenCV frame."""
        rgb_frame = cv2.cvtColor(bgr_frame, cv2.COLOR_BGR2RGB)
        rgb_frame = np.ascontiguousarray(rgb_frame)

        if self._mode == "tasks":
            return self._detect_tasks(rgb_frame)
        return self._detect_solutions(rgb_frame)

    def _detect_tasks(self, rgb_frame: np.ndarray) -> List[Dict]:
        mp_image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb_frame)
        now_ms = int(time.monotonic() * 1000)
        if now_ms <= self._last_timestamp_ms:
            now_ms = self._last_timestamp_ms + 1
        self._last_timestamp_ms = now_ms

        result = self._landmarker.detect_for_video(mp_image, now_ms)
        detections: List[Dict] = []

        if not result.hand_landmarks:
            return detections

        for idx, hand_lms in enumerate(result.hand_landmarks):
            handedness = "Right"
            score = 1.0
            if idx < len(result.handedness) and result.handedness[idx]:
                cat = result.handedness[idx][0]
                handedness = cat.category_name or "Right"
                score = float(cat.score) if cat.score is not None else 1.0

            detections.append(
                {
                    "handedness": handedness,
                    "score": score,
                    "landmarks": [
                        {"x": float(lm.x), "y": float(lm.y), "z": float(lm.z)}
                        for lm in hand_lms
                    ],
                }
            )
        return detections

    def _detect_solutions(self, rgb_frame: np.ndarray) -> List[Dict]:
        results = self._solutions_hands.process(rgb_frame)
        detections: List[Dict] = []

        if not results.multi_hand_landmarks:
            return detections

        for idx, hand_lms in enumerate(results.multi_hand_landmarks):
            handedness = "Right"
            score = 1.0
            if results.multi_handedness and idx < len(results.multi_handedness):
                classification = results.multi_handedness[idx].classification[0]
                handedness = classification.label or "Right"
                score = float(classification.score)

            detections.append(
                {
                    "handedness": handedness,
                    "score": score,
                    "landmarks": [
                        {"x": float(lm.x), "y": float(lm.y), "z": float(lm.z)}
                        for lm in hand_lms.landmark
                    ],
                }
            )
        return detections

    def close(self) -> None:
        """Release MediaPipe resources cleanly."""
        if self._landmarker is not None:
            try:
                self._landmarker.close()
            except Exception:
                pass
            self._landmarker = None

        if self._solutions_hands is not None:
            try:
                self._solutions_hands.close()
            except Exception:
                pass
            self._solutions_hands = None
