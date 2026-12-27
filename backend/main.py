"""GestureVerse – Application 1: Real-time Hand Gesture Detection Camera.

Captures live webcam frames, detects up to 2 hands (21 landmarks each) with MediaPipe,
recognizes gestures, displays an OpenCV telemetry HUD, and streams normalized hand data
over WebSocket to the React Three Fiber 3D Virtual Playground.
"""

from __future__ import annotations

import argparse
import logging
import sys
import time
from pathlib import Path
from typing import Optional

import cv2

import config
from gesture_recognizer import GestureRecognizer
from hand_tracker import HandTracker
from renderer import CameraRenderer
from ws_server import GestureWebSocketServer

WINDOW_TITLE = "GestureVerse – AI Hand Gesture Camera"

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%H:%M:%S",
)
logger = logging.getLogger("gestureverse.main")


def open_camera(index: int, width: int, height: int, fps: int) -> Optional[cv2.VideoCapture]:
    """Open a webcam capture device with Windows DirectShow fallback."""
    backends = []
    if sys.platform.startswith("win"):
        backends.append(("CAP_DSHOW", cv2.CAP_DSHOW))
    backends.append(("DEFAULT", cv2.CAP_ANY))

    for name, backend in backends:
        cap = cv2.VideoCapture(index, backend)
        if cap.isOpened():
            cap.set(cv2.CAP_PROP_FRAME_WIDTH, width)
            cap.set(cv2.CAP_PROP_FRAME_HEIGHT, height)
            cap.set(cv2.CAP_PROP_FPS, fps)
            cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
            ok, test_frame = cap.read()
            if ok and test_frame is not None:
                actual_w = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
                actual_h = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
                logger.info(
                    "Camera %d opened via %s (%dx%d)", index, name, actual_w, actual_h
                )
                return cap
        cap.release()
    return None


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="GestureVerse – Real-time 3D Hand Gesture Detection Camera"
    )
    parser.add_argument("--camera", type=int, default=config.CAMERA_INDEX, help="Webcam index")
    parser.add_argument("--host", type=str, default=config.WS_HOST, help="WebSocket host")
    parser.add_argument("--port", type=int, default=config.WS_PORT, help="WebSocket port")
    parser.add_argument("--width", type=int, default=config.CAMERA_WIDTH, help="Capture width")
    parser.add_argument("--height", type=int, default=config.CAMERA_HEIGHT, help="Capture height")
    parser.add_argument("--fps", type=int, default=config.CAMERA_FPS, help="Target camera FPS")
    parser.add_argument(
        "--no-mirror", action="store_true", help="Disable horizontal mirroring of webcam feed"
    )
    parser.add_argument(
        "--headless",
        action="store_true",
        help="Run detection and WebSocket server without opening the OpenCV preview window",
    )
    parser.add_argument(
        "--model-path",
        type=str,
        default=str(config.DEFAULT_MODEL_PATH),
        help="Path to MediaPipe hand_landmarker.task model file",
    )
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    mirror = not args.no_mirror
    show_landmarks = True
    show_hud = True

    print("=" * 64)
    print("  GestureVerse – AI-Powered Hand Gesture Detection Camera")
    print("=" * 64)

    # 1. Start WebSocket server first so clients can connect immediately
    ws_server = GestureWebSocketServer(host=args.host, port=args.port)
    try:
        ws_server.start()
        print(f"  [OK] WebSocket server active at {ws_server.url}")
    except OSError as exc:
        logger.error(
            "Could not bind WebSocket server on %s:%d (%s). "
            "Check if another instance is already running.",
            args.host,
            args.port,
            exc,
        )
        return 1

    # 2. Initialize MediaPipe hand tracker
    try:
        tracker = HandTracker(model_path=Path(args.model_path))
        print(f"  [OK] MediaPipe tracker initialized ({tracker.backend_name} API)")
    except Exception as exc:
        logger.error("Failed to initialize MediaPipe HandTracker: %s", exc)
        ws_server.stop()
        return 1

    recognizer = GestureRecognizer()
    renderer = CameraRenderer()

    # 3. Open webcam
    cap = open_camera(args.camera, args.width, args.height, args.fps)
    if cap is None:
        logger.error(
            "Unable to open webcam index %d. Verify that a camera is connected, "
            "permitted by OS privacy settings, and not in use by another app.",
            args.camera,
        )
        tracker.close()
        ws_server.stop()
        return 1

    print(f"  [OK] Webcam {args.camera} streaming.")
    if not args.headless:
        print("  Controls: [Q]/[ESC] Quit  [M] Mirror  [L] Skeleton  [H] HUD")
    print("=" * 64)

    prev_time = time.monotonic()
    smooth_fps = 0.0
    frame_seq = 0
    failed_reads = 0

    try:
        while True:
            ok, frame = cap.read()
            if not ok or frame is None:
                failed_reads += 1
                if failed_reads == 1:
                    logger.warning("Webcam frame drop detected; attempting recovery...")
                # Broadcast status heartbeat while recovering
                ws_server.broadcast(
                    {
                        "type": "frame",
                        "seq": frame_seq,
                        "timestamp": time.time() * 1000.0,
                        "fps": round(smooth_fps, 1),
                        "camera_status": "reconnecting",
                        "hands": [],
                        "two_hand": None,
                    }
                )
                if failed_reads >= 25:
                    cap.release()
                    time.sleep(config.CAMERA_RETRY_INTERVAL)
                    cap = open_camera(args.camera, args.width, args.height, args.fps)
                    if cap is None:
                        logger.warning("Webcam still unavailable; retrying...")
                        continue
                    failed_reads = 0
                    logger.info("Webcam reconnected successfully.")
                continue

            failed_reads = 0
            if mirror:
                frame = cv2.flip(frame, 1)

            now_mono = time.monotonic()
            dt = now_mono - prev_time
            prev_time = now_mono
            if dt > 0:
                inst_fps = 1.0 / dt
                smooth_fps = inst_fps if smooth_fps == 0.0 else (smooth_fps * 0.88 + inst_fps * 0.12)

            # Detect up to 2 hands and classify gestures
            detections = tracker.detect(frame)
            hands, two_hand = recognizer.process_frame(detections, timestamp=now_mono)

            frame_seq += 1
            payload = {
                "type": "frame",
                "seq": frame_seq,
                "timestamp": time.time() * 1000.0,
                "fps": round(smooth_fps, 1),
                "camera_status": "active",
                "mirror": mirror,
                "frame_size": {"width": frame.shape[1], "height": frame.shape[0]},
                "hand_labels": [h["handedness"] for h in hands],
                "hands": hands,
                "two_hand": two_hand,
            }
            ws_server.broadcast(payload)

            if not args.headless:
                display = renderer.render(
                    frame=frame,
                    hands=hands,
                    fps=smooth_fps,
                    ws_clients=ws_server.client_count,
                    ws_port=args.port,
                    backend_name=tracker.backend_name,
                    show_landmarks=show_landmarks,
                    show_hud=show_hud,
                    mirror=mirror,
                    two_hand=two_hand,
                )
                cv2.imshow(WINDOW_TITLE, display)

                key = cv2.waitKey(1) & 0xFF
                if key in (ord("q"), ord("Q"), 27):
                    logger.info("Shutdown requested via keyboard.")
                    break
                if key in (ord("m"), ord("M")):
                    mirror = not mirror
                    recognizer.reset()
                elif key in (ord("l"), ord("L")):
                    show_landmarks = not show_landmarks
                elif key in (ord("h"), ord("H")):
                    show_hud = not show_hud

                # Exit cleanly if the user clicks the window X button
                if cv2.getWindowProperty(WINDOW_TITLE, cv2.WND_PROP_VISIBLE) < 1:
                    logger.info("Preview window closed.")
                    break
            else:
                # Yield briefly in headless mode to keep CPU usage reasonable
                time.sleep(0.001)

    except KeyboardInterrupt:
        logger.info("Interrupted by user (Ctrl+C).")
    finally:
        logger.info("Releasing camera, tracker, and WebSocket resources...")
        if cap is not None:
            cap.release()
        if not args.headless:
            cv2.destroyAllWindows()
        tracker.close()
        ws_server.stop()
        print("[GestureVerse] Shutdown complete.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
