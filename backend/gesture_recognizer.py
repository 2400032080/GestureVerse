"""Scale-invariant hand gesture recognition with smoothing and swipe detection."""

from __future__ import annotations

import math
import time
from collections import Counter, deque
from dataclasses import dataclass, field
from typing import Deque, Dict, List, Optional, Sequence, Tuple

import config

Point3D = Dict[str, float]


def _dist2d(a: Point3D, b: Point3D) -> float:
    return math.hypot(a["x"] - b["x"], a["y"] - b["y"])


def _dist3d(a: Point3D, b: Point3D) -> float:
    return math.sqrt(
        (a["x"] - b["x"]) ** 2
        + (a["y"] - b["y"]) ** 2
        + (a["z"] - b["z"]) ** 2
    )


def _clamp(value: float, low: float = 0.0, high: float = 1.0) -> float:
    return max(low, min(high, value))


@dataclass
class _HandTrackState:
    """Per-hand temporal history for smoothing, velocity, and swipe detection."""

    gesture_history: Deque[str] = field(
        default_factory=lambda: deque(maxlen=config.SMOOTHING_WINDOW)
    )
    palm_history: Deque[Tuple[float, float, float, float]] = field(
        default_factory=lambda: deque(maxlen=config.SWIPE_HISTORY_SIZE)
    )
    is_pinching: bool = False
    last_swipe_time: float = 0.0
    active_swipe: Optional[str] = None
    active_swipe_until: float = 0.0
    last_seen: float = 0.0


class GestureRecognizer:
    """Classifies static and dynamic gestures from 21 normalized hand landmarks."""

    def __init__(self) -> None:
        self._states: Dict[str, _HandTrackState] = {}

    def reset(self) -> None:
        """Clear all per-hand tracking history."""
        self._states.clear()

    def _get_state(self, hand_key: str, now: float) -> _HandTrackState:
        state = self._states.get(hand_key)
        if state is None or (now - state.last_seen) > 0.75:
            state = _HandTrackState()
            self._states[hand_key] = state
        state.last_seen = now
        return state

    def _prune_stale(self, now: float) -> None:
        stale_keys = [
            key for key, st in self._states.items() if (now - st.last_seen) > 2.0
        ]
        for key in stale_keys:
            del self._states[key]

    @staticmethod
    def _palm_size(lm: Sequence[Point3D]) -> float:
        wrist = lm[0]
        middle_mcp = lm[9]
        index_mcp = lm[5]
        pinky_mcp = lm[17]
        vertical = _dist2d(wrist, middle_mcp)
        width = _dist2d(index_mcp, pinky_mcp)
        return max(vertical, width, 1e-4)

    @staticmethod
    def _palm_center(lm: Sequence[Point3D]) -> Point3D:
        indices = (0, 5, 9, 13, 17)
        count = float(len(indices))
        return {
            "x": sum(lm[i]["x"] for i in indices) / count,
            "y": sum(lm[i]["y"] for i in indices) / count,
            "z": sum(lm[i]["z"] for i in indices) / count,
        }

    @staticmethod
    def _finger_extended(
        lm: Sequence[Point3D],
        tip_idx: int,
        pip_idx: int,
        mcp_idx: int,
        palm_scale: float,
    ) -> bool:
        wrist = lm[0]
        tip_dist = _dist2d(lm[tip_idx], wrist)
        pip_dist = _dist2d(lm[pip_idx], wrist)
        mcp_dist = _dist2d(lm[mcp_idx], wrist)
        margin = palm_scale * config.FINGER_EXTEND_MARGIN
        return (tip_dist > pip_dist + margin) and (tip_dist > mcp_dist + margin)

    @staticmethod
    def _thumb_extended(lm: Sequence[Point3D], palm_scale: float) -> bool:
        thumb_tip = lm[4]
        thumb_ip = lm[3]
        thumb_mcp = lm[2]
        index_mcp = lm[5]
        pinky_mcp = lm[17]

        # Tip must be further from pinky MCP than IP/MCP and clearly away from index MCP
        spread_from_pinky = _dist2d(thumb_tip, pinky_mcp) > _dist2d(thumb_ip, pinky_mcp) + (
            palm_scale * 0.05
        )
        away_from_palm = _dist2d(thumb_tip, index_mcp) > (
            palm_scale * config.THUMB_EXTEND_RATIO
        )
        longer_than_mcp = _dist2d(thumb_tip, pinky_mcp) > _dist2d(thumb_mcp, pinky_mcp) + (
            palm_scale * 0.12
        )
        return (spread_from_pinky and away_from_palm) or (
            away_from_palm and longer_than_mcp
        )

    @staticmethod
    def _is_thumbs_up(
        lm: Sequence[Point3D],
        fingers: Dict[str, bool],
        palm_scale: float,
    ) -> bool:
        if any((fingers["index"], fingers["middle"], fingers["ring"], fingers["pinky"])):
            return False
        thumb_tip = lm[4]
        thumb_mcp = lm[2]
        wrist = lm[0]
        index_mcp = lm[5]

        # In image coordinates smaller y means higher on screen.
        tip_above_mcp = (thumb_mcp["y"] - thumb_tip["y"]) > (
            palm_scale * config.THUMBS_UP_VERTICAL_RATIO
        )
        tip_above_index_knuckle = (index_mcp["y"] - thumb_tip["y"]) > (
            palm_scale * 0.25
        )
        tip_above_wrist = (wrist["y"] - thumb_tip["y"]) > (palm_scale * 0.65)

        dx = abs(thumb_tip["x"] - thumb_mcp["x"])
        dy = thumb_mcp["y"] - thumb_tip["y"]
        mostly_vertical = dy > (dx * 1.15)
        return tip_above_mcp and tip_above_index_knuckle and tip_above_wrist and mostly_vertical

    def _classify_static(
        self,
        lm: Sequence[Point3D],
        palm_scale: float,
        state: _HandTrackState,
    ) -> Tuple[str, float, float, Dict[str, bool]]:
        pinch_dist = _dist2d(lm[4], lm[8]) / palm_scale
        # Smooth pinch strength: 1.0 when touching, 0.0 when wide open
        pinch_strength = _clamp(
            (0.95 - pinch_dist) / (0.95 - config.PINCH_THRESHOLD_RATIO)
        )

        fingers = {
            "thumb": self._thumb_extended(lm, palm_scale),
            "index": self._finger_extended(lm, 8, 6, 5, palm_scale),
            "middle": self._finger_extended(lm, 12, 10, 9, palm_scale),
            "ring": self._finger_extended(lm, 16, 14, 13, palm_scale),
            "pinky": self._finger_extended(lm, 20, 18, 17, palm_scale),
        }

        four_fingers = (
            fingers["index"],
            fingers["middle"],
            fingers["ring"],
            fingers["pinky"],
        )
        extended_count = sum(four_fingers)

        # Avoid confusing a closed fist (where thumb rests near curled index tip) with a pinch.
        index_reaches_out = _dist2d(lm[8], lm[0]) > _dist2d(lm[5], lm[0]) * 1.1
        other_fingers_open = any((fingers["middle"], fingers["ring"], fingers["pinky"]))
        pinch_pose_valid = other_fingers_open or index_reaches_out

        # Hysteresis prevents pinch flicker right on the threshold boundary
        if state.is_pinching:
            is_pinch = pinch_pose_valid and (pinch_dist < config.PINCH_RELEASE_RATIO)
        else:
            is_pinch = pinch_pose_valid and (pinch_dist < config.PINCH_THRESHOLD_RATIO)
        state.is_pinching = is_pinch

        # Priority order resolves overlapping poses cleanly
        if is_pinch:
            confidence = _clamp(0.7 + (1.0 - pinch_dist / config.PINCH_RELEASE_RATIO) * 0.3)
            return "pinch", confidence, pinch_dist, fingers

        if self._is_thumbs_up(lm, fingers, palm_scale):
            vertical_ratio = (lm[2]["y"] - lm[4]["y"]) / palm_scale
            confidence = _clamp(0.72 + (vertical_ratio - 0.45) * 0.4)
            return "thumbs_up", confidence, pinch_dist, fingers

        if extended_count == 4 and fingers["thumb"]:
            return "open_palm", 0.96, pinch_dist, fingers

        if extended_count == 4 and not fingers["thumb"]:
            return "open_palm", 0.84, pinch_dist, fingers

        if (
            fingers["index"]
            and fingers["middle"]
            and not fingers["ring"]
            and not fingers["pinky"]
        ):
            v_spread = _dist2d(lm[8], lm[12]) / palm_scale
            if v_spread >= config.PEACE_SPREAD_RATIO:
                return "peace", _clamp(0.8 + min(v_spread, 0.8) * 0.2), pinch_dist, fingers

        if (
            fingers["index"]
            and not fingers["middle"]
            and not fingers["ring"]
            and not fingers["pinky"]
        ):
            return "pointing", 0.93, pinch_dist, fingers

        if extended_count == 0 and not fingers["thumb"]:
            return "fist", 0.95, pinch_dist, fingers

        if extended_count == 0:
            # Thumb slightly out without clear upward orientation still counts as fist
            return "fist", 0.8, pinch_dist, fingers

        return "none", 0.35, pinch_dist, fingers

    @staticmethod
    def _compute_velocity(
        history: Deque[Tuple[float, float, float, float]],
    ) -> Point3D:
        if len(history) < 2:
            return {"x": 0.0, "y": 0.0, "z": 0.0}
        # Use up to last 4 samples for smooth, low-lag throw velocity
        sample_a = history[max(0, len(history) - 4)]
        sample_b = history[-1]
        dt = sample_b[0] - sample_a[0]
        if dt <= 1e-4:
            return {"x": 0.0, "y": 0.0, "z": 0.0}
        return {
            "x": (sample_b[1] - sample_a[1]) / dt,
            "y": (sample_b[2] - sample_a[2]) / dt,
            "z": (sample_b[3] - sample_a[3]) / dt,
        }

    @staticmethod
    def _detect_swipe(
        state: _HandTrackState,
        now: float,
    ) -> Optional[str]:
        if len(state.palm_history) < 4:
            return None
        if (now - state.last_swipe_time) < config.SWIPE_COOLDOWN_SEC:
            return None

        t0, x0, y0, _ = state.palm_history[0]
        t1, x1, y1, _ = state.palm_history[-1]
        dt = t1 - t0
        if dt < 0.05 or dt > 0.65:
            return None

        dx = x1 - x0
        dy = y1 - y0
        speed_x = abs(dx) / dt
        speed_y = abs(dy) / dt

        swipe: Optional[str] = None
        if (
            abs(dx) >= config.SWIPE_MIN_DISPLACEMENT
            and abs(dx) > abs(dy) * 1.35
            and speed_x >= config.SWIPE_MIN_SPEED
        ):
            swipe = "swipe_right" if dx > 0 else "swipe_left"
        elif (
            abs(dy) >= config.SWIPE_MIN_DISPLACEMENT
            and abs(dy) > abs(dx) * 1.35
            and speed_y >= config.SWIPE_MIN_SPEED
        ):
            swipe = "swipe_down" if dy > 0 else "swipe_up"

        if swipe is not None:
            state.last_swipe_time = now
            state.active_swipe = swipe
            state.active_swipe_until = now + config.SWIPE_DISPLAY_SEC
            state.palm_history.clear()
        return swipe

    def process_hand(
        self,
        landmarks: Sequence[Point3D],
        handedness: str,
        score: float,
        timestamp: Optional[float] = None,
        hand_id: int = 0,
    ) -> Dict:
        """Analyze one detected hand and return full structured telemetry."""
        now = time.monotonic() if timestamp is None else timestamp
        hand_key = f"{handedness}_{hand_id}"
        state = self._get_state(hand_key, now)

        palm_scale = self._palm_size(landmarks)
        palm_center = self._palm_center(landmarks)

        # Record palm motion for velocity and swipe detection
        state.palm_history.append(
            (now, palm_center["x"], palm_center["y"], palm_center["z"])
        )
        velocity = self._compute_velocity(state.palm_history)

        raw_gesture, confidence, pinch_dist, fingers = self._classify_static(
            landmarks, palm_scale, state
        )

        # Temporal smoothing via majority vote (pinch responds quickly for snappy grabbing)
        state.gesture_history.append(raw_gesture)
        if raw_gesture == "pinch":
            smoothed_gesture = "pinch"
        else:
            counts = Counter(state.gesture_history)
            smoothed_gesture = counts.most_common(1)[0][0]

        # Dynamic swipe detection (triggered even while palm moves fast)
        swipe_event = self._detect_swipe(state, now)
        if state.active_swipe and now <= state.active_swipe_until:
            active_swipe = state.active_swipe
        else:
            active_swipe = None
            state.active_swipe = None

        display_gesture = active_swipe if active_swipe else smoothed_gesture

        # Choose intuitive cursor point per gesture
        if smoothed_gesture == "pinch":
            cursor = {
                "x": (landmarks[4]["x"] + landmarks[8]["x"]) * 0.5,
                "y": (landmarks[4]["y"] + landmarks[8]["y"]) * 0.5,
                "z": (landmarks[4]["z"] + landmarks[8]["z"]) * 0.5,
            }
        elif smoothed_gesture == "pointing":
            cursor = dict(landmarks[8])
        else:
            cursor = dict(palm_center)

        # Hand roll orientation from wrist (0) to middle MCP (9)
        roll_rad = math.atan2(
            landmarks[9]["x"] - landmarks[0]["x"],
            -(landmarks[9]["y"] - landmarks[0]["y"]),
        )

        pinch_strength = _clamp(
            (0.95 - pinch_dist) / (0.95 - config.PINCH_THRESHOLD_RATIO)
        )

        # Motion trail points for HUD visualization
        trail = [
            {"x": round(px, 4), "y": round(py, 4)}
            for _, px, py, _ in state.palm_history
        ]

        return {
            "id": hand_id,
            "handedness": handedness,
            "score": round(float(score), 3),
            "gesture": display_gesture,
            "static_gesture": smoothed_gesture,
            "swipe": swipe_event,
            "confidence": round(float(confidence), 3),
            "pinch_distance": round(float(pinch_dist), 4),
            "pinch_strength": round(float(pinch_strength), 3),
            "is_pinching": bool(state.is_pinching),
            "palm_size": round(float(palm_scale), 4),
            "rotation_z": round(float(roll_rad), 4),
            "finger_states": fingers,
            "palm_center": {
                "x": round(palm_center["x"], 4),
                "y": round(palm_center["y"], 4),
                "z": round(palm_center["z"], 4),
            },
            "cursor": {
                "x": round(cursor["x"], 4),
                "y": round(cursor["y"], 4),
                "z": round(cursor["z"], 4),
            },
            "velocity": {
                "x": round(velocity["x"], 4),
                "y": round(velocity["y"], 4),
                "z": round(velocity["z"], 4),
            },
            "landmarks": [
                {
                    "x": round(float(p["x"]), 4),
                    "y": round(float(p["y"]), 4),
                    "z": round(float(p["z"]), 4),
                }
                for p in landmarks
            ],
            "trail": trail,
        }

    def process_frame(
        self,
        detections: Sequence[Dict],
        timestamp: Optional[float] = None,
    ) -> Tuple[List[Dict], Optional[Dict]]:
        """Process all detected hands in a frame and compute two-hand metrics."""
        now = time.monotonic() if timestamp is None else timestamp
        hands: List[Dict] = []

        # Track per-handedness states independently and prevent duplicate Left/Right labels
        resolved_detections: List[Dict] = [dict(det) for det in detections[: config.MAX_NUM_HANDS]]
        if (
            len(resolved_detections) == 2
            and resolved_detections[0].get("handedness") == resolved_detections[1].get("handedness")
        ):
            # Disambiguate rare duplicate labels using horizontal wrist/palm position
            x0 = resolved_detections[0]["landmarks"][0]["x"]
            x1 = resolved_detections[1]["landmarks"][0]["x"]
            if x0 <= x1:
                resolved_detections[0]["handedness"] = "Left"
                resolved_detections[1]["handedness"] = "Right"
            else:
                resolved_detections[0]["handedness"] = "Right"
                resolved_detections[1]["handedness"] = "Left"

        for idx, det in enumerate(resolved_detections):
            label = det.get("handedness", "Right")
            hand_id = 0 if label == "Left" else 1
            hand_info = self.process_hand(
                landmarks=det["landmarks"],
                handedness=label,
                score=det.get("score", 1.0),
                timestamp=now,
                hand_id=hand_id if label in ("Left", "Right") else idx,
            )
            hands.append(hand_info)

        # Stable ordering: always Left first, then Right
        hands.sort(key=lambda h: 0 if h["handedness"] == "Left" else 1)

        self._prune_stale(now)

        two_hand = None
        if len(hands) >= 2:
            left_hand = hands[0]
            right_hand = hands[1]
            p1, p2 = left_hand["palm_center"], right_hand["palm_center"]
            dist = _dist2d(p1, p2)
            angle = math.atan2(p2["y"] - p1["y"], p2["x"] - p1["x"])
            depth_diff = p2["z"] - p1["z"]
            both_pinching = bool(left_hand["is_pinching"] and right_hand["is_pinching"])
            both_open = bool(
                left_hand["static_gesture"] == "open_palm"
                and right_hand["static_gesture"] == "open_palm"
            )
            both_fist = bool(
                left_hand["static_gesture"] == "fist"
                and right_hand["static_gesture"] == "fist"
            )
            mode = (
                "transform_object"
                if both_pinching
                else "camera_zoom_orbit"
                if both_open
                else "dual_track"
            )
            two_hand = {
                "distance": round(dist, 4),
                "angle": round(angle, 4),
                "depth_diff": round(depth_diff, 4),
                "midpoint": {
                    "x": round((p1["x"] + p2["x"]) * 0.5, 4),
                    "y": round((p1["y"] + p2["y"]) * 0.5, 4),
                    "z": round((p1["z"] + p2["z"]) * 0.5, 4),
                },
                "both_pinching": both_pinching,
                "both_open": both_open,
                "both_fist": both_fist,
                "mode": mode,
            }

        return hands, two_hand
