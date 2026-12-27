"""Unit tests for GestureRecognizer using synthetic 21-landmark hand poses."""

from __future__ import annotations

import sys
from pathlib import Path
from typing import Dict, List

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from gesture_recognizer import GestureRecognizer


def _pt(x: float, y: float, z: float = 0.0) -> Dict[str, float]:
    return {"x": x, "y": y, "z": z}


def make_hand(
    thumb_ext: bool = False,
    index_ext: bool = False,
    middle_ext: bool = False,
    ring_ext: bool = False,
    pinky_ext: bool = False,
    pinch: bool = False,
    thumbs_up: bool = False,
    offset_x: float = 0.5,
    offset_y: float = 0.65,
    scale: float = 1.0,
) -> List[Dict[str, float]]:
    """Build a geometrically accurate 21-landmark hand for gesture unit tests."""
    lm = [_pt(0.0, 0.0) for _ in range(21)]

    def s(x: float, y: float) -> Dict[str, float]:
        return _pt(offset_x + x * scale, offset_y + y * scale, 0.0)

    # Wrist & MCP knuckles (negative y is UP in image coordinates)
    lm[0] = s(0.0, 0.0)
    lm[1] = s(-0.04, -0.03)
    lm[2] = s(-0.07, -0.07)
    lm[5] = s(-0.05, -0.14)
    lm[9] = s(0.0, -0.15)
    lm[13] = s(0.045, -0.14)
    lm[17] = s(0.085, -0.12)

    # Helper for fingers 2..5
    def set_finger(mcp: int, pip: int, dip: int, tip: int, x: float, extended: bool, tip_dx: float = 0.0) -> None:
        if extended:
            lm[pip] = s(x + tip_dx * 0.3, -0.20)
            lm[dip] = s(x + tip_dx * 0.65, -0.25)
            lm[tip] = s(x + tip_dx, -0.30)
        else:
            lm[pip] = s(x, -0.17)
            lm[dip] = s(x, -0.12)
            lm[tip] = s(x, -0.09)

    set_finger(5, 6, 7, 8, -0.05, index_ext, tip_dx=-0.02)
    set_finger(9, 10, 11, 12, 0.0, middle_ext, tip_dx=0.03)
    set_finger(13, 14, 15, 16, 0.045, ring_ext, tip_dx=0.02)
    set_finger(17, 18, 19, 20, 0.085, pinky_ext, tip_dx=0.03)

    if thumbs_up:
        lm[3] = s(-0.065, -0.14)
        lm[4] = s(-0.06, -0.24)
    elif pinch:
        lm[3] = s(-0.09, -0.13)
        lm[4] = s(-0.07, -0.19)
        lm[6] = s(-0.06, -0.18)
        lm[7] = s(-0.065, -0.20)
        lm[8] = s(-0.068, -0.195)
    elif thumb_ext:
        lm[3] = s(-0.11, -0.10)
        lm[4] = s(-0.15, -0.14)
    else:
        lm[3] = s(-0.035, -0.09)
        lm[4] = s(-0.015, -0.11)

    return lm


def test_open_palm():
    rec = GestureRecognizer()
    lm = make_hand(thumb_ext=True, index_ext=True, middle_ext=True, ring_ext=True, pinky_ext=True)
    result = rec.process_hand(lm, "Right", 0.99, timestamp=1.0)
    assert result["gesture"] == "open_palm"
    assert all(result["finger_states"].values())


def test_fist():
    rec = GestureRecognizer()
    lm = make_hand()
    result = rec.process_hand(lm, "Right", 0.99, timestamp=1.0)
    assert result["gesture"] == "fist"
    assert not any(result["finger_states"].values())


def test_pinch():
    rec = GestureRecognizer()
    lm = make_hand(pinch=True, middle_ext=True, ring_ext=True, pinky_ext=True)
    result = rec.process_hand(lm, "Right", 0.99, timestamp=1.0)
    assert result["gesture"] == "pinch"
    assert result["is_pinching"] is True
    assert result["pinch_strength"] > 0.7


def test_pointing():
    rec = GestureRecognizer()
    lm = make_hand(index_ext=True)
    result = rec.process_hand(lm, "Right", 0.99, timestamp=1.0)
    assert result["gesture"] == "pointing"


def test_peace_sign():
    rec = GestureRecognizer()
    lm = make_hand(index_ext=True, middle_ext=True)
    result = rec.process_hand(lm, "Right", 0.99, timestamp=1.0)
    assert result["gesture"] == "peace"


def test_thumbs_up():
    rec = GestureRecognizer()
    lm = make_hand(thumbs_up=True)
    result = rec.process_hand(lm, "Right", 0.99, timestamp=1.0)
    assert result["gesture"] == "thumbs_up"


def test_scale_invariance():
    rec = GestureRecognizer()
    for scale in (0.45, 0.9, 1.6):
        lm = make_hand(thumb_ext=True, index_ext=True, middle_ext=True, ring_ext=True, pinky_ext=True, scale=scale)
        res = rec.process_hand(lm, "Left", 0.98, timestamp=1.0)
        assert res["gesture"] == "open_palm"


@pytest.mark.parametrize(
    "dx,dy,expected",
    [
        (0.28, 0.0, "swipe_right"),
        (-0.28, 0.0, "swipe_left"),
        (0.0, -0.26, "swipe_up"),
        (0.0, 0.26, "swipe_down"),
    ],
)
def test_swipes(dx: float, dy: float, expected: str):
    rec = GestureRecognizer()
    steps = 6
    swipe_detected = None
    for i in range(steps):
        frac = i / (steps - 1)
        lm = make_hand(
            thumb_ext=True,
            index_ext=True,
            middle_ext=True,
            ring_ext=True,
            pinky_ext=True,
            offset_x=0.5 + dx * frac,
            offset_y=0.5 + dy * frac,
        )
        res = rec.process_hand(lm, "Right", 0.99, timestamp=1.0 + i * 0.04)
        if res["swipe"]:
            swipe_detected = res["swipe"]
    assert swipe_detected == expected


def test_two_hand_metrics():
    rec = GestureRecognizer()
    h1 = make_hand(pinch=True, offset_x=0.3, offset_y=0.6)
    h2 = make_hand(pinch=True, offset_x=0.7, offset_y=0.6)
    hands, two_hand = rec.process_frame(
        [
            {"handedness": "Left", "score": 0.98, "landmarks": h1},
            {"handedness": "Right", "score": 0.99, "landmarks": h2},
        ],
        timestamp=1.0,
    )
    assert len(hands) == 2
    assert two_hand is not None
    assert two_hand["both_pinching"] is True
    assert two_hand["mode"] == "transform_object"
    assert hands[0]["handedness"] == "Left"
    assert hands[1]["handedness"] == "Right"
    assert 0.35 < two_hand["distance"] < 0.45
    assert 0.48 < two_hand["midpoint"]["x"] < 0.52


def test_duplicate_label_disambiguation():
    rec = GestureRecognizer()
    # Both reported as "Right" by detector; left-most hand should become Left.
    left_pose = make_hand(thumb_ext=True, index_ext=True, middle_ext=True, ring_ext=True, pinky_ext=True, offset_x=0.25)
    right_pose = make_hand(offset_x=0.75)
    hands, two_hand = rec.process_frame(
        [
            {"handedness": "Right", "score": 0.9, "landmarks": right_pose},
            {"handedness": "Right", "score": 0.9, "landmarks": left_pose},
        ],
        timestamp=2.0,
    )
    assert [h["handedness"] for h in hands] == ["Left", "Right"]
    assert hands[0]["gesture"] == "open_palm"
    assert hands[1]["gesture"] == "fist"
    assert two_hand is not None
    assert two_hand["mode"] == "dual_track"
