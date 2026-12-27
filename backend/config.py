"""Configuration constants for the GestureVerse Python backend."""

from pathlib import Path

# Paths
BACKEND_DIR = Path(__file__).resolve().parent
MODEL_DIR = BACKEND_DIR / "models"
DEFAULT_MODEL_PATH = MODEL_DIR / "hand_landmarker.task"
HAND_LANDMARKER_MODEL_URL = (
    "https://storage.googleapis.com/mediapipe-models/"
    "hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task"
)

# WebSocket Server
WS_HOST = "127.0.0.1"
WS_PORT = 8765
PROTOCOL_VERSION = "1.0.0"

# Camera defaults
CAMERA_INDEX = 0
CAMERA_WIDTH = 1280
CAMERA_HEIGHT = 720
CAMERA_FPS = 30
MIRROR_FRAME = True
CAMERA_RETRY_INTERVAL = 2.0

# MediaPipe tracking defaults
MAX_NUM_HANDS = 2
MIN_DETECTION_CONFIDENCE = 0.65
MIN_PRESENCE_CONFIDENCE = 0.6
MIN_TRACKING_CONFIDENCE = 0.6

# Gesture recognition thresholds (scale-invariant ratios relative to palm size)
PINCH_THRESHOLD_RATIO = 0.36
PINCH_RELEASE_RATIO = 0.46
FINGER_EXTEND_MARGIN = 0.08
THUMB_EXTEND_RATIO = 0.55
THUMBS_UP_VERTICAL_RATIO = 0.45
PEACE_SPREAD_RATIO = 0.25

# Temporal smoothing & swipe detection
SMOOTHING_WINDOW = 5
SWIPE_HISTORY_SIZE = 10
SWIPE_MIN_DISPLACEMENT = 0.17
SWIPE_MIN_SPEED = 0.75  # normalized screen units per second
SWIPE_COOLDOWN_SEC = 0.65
SWIPE_DISPLAY_SEC = 0.85

# All supported gestures
SUPPORTED_GESTURES = [
    "open_palm",
    "fist",
    "pinch",
    "pointing",
    "peace",
    "thumbs_up",
    "swipe_left",
    "swipe_right",
    "swipe_up",
    "swipe_down",
]

# 21-landmark hand skeleton connections (standard MediaPipe topology)
HAND_CONNECTIONS = [
    # Palm
    (0, 1), (0, 5), (5, 9), (9, 13), (13, 17), (0, 17),
    # Thumb
    (1, 2), (2, 3), (3, 4),
    # Index finger
    (5, 6), (6, 7), (7, 8),
    # Middle finger
    (9, 10), (10, 11), (11, 12),
    # Ring finger
    (13, 14), (14, 15), (15, 16),
    # Pinky finger
    (17, 18), (18, 19), (19, 20),
]

FINGERTIP_INDICES = (4, 8, 12, 16, 20)

# Futuristic BGR Color Palette for OpenCV HUD
COLORS = {
    "cyan": (255, 229, 0),
    "blue": (255, 160, 40),
    "magenta": (245, 70, 215),
    "violet": (255, 100, 155),
    "emerald": (160, 255, 60),
    "amber": (50, 195, 255),
    "coral": (100, 110, 255),
    "white": (248, 250, 252),
    "muted": (175, 185, 205),
    "panel_bg": (18, 15, 28),
    "border": (95, 85, 125),
}

# Hand-specific colors (BGR)
HAND_COLORS = {
    "Right": COLORS["cyan"],
    "Left": COLORS["magenta"],
}

# Gesture accent colors (BGR)
GESTURE_COLORS = {
    "none": COLORS["muted"],
    "open_palm": COLORS["cyan"],
    "fist": COLORS["coral"],
    "pinch": COLORS["amber"],
    "pointing": COLORS["emerald"],
    "peace": COLORS["violet"],
    "thumbs_up": COLORS["emerald"],
    "swipe_left": COLORS["magenta"],
    "swipe_right": COLORS["cyan"],
    "swipe_up": COLORS["emerald"],
    "swipe_down": COLORS["amber"],
}
