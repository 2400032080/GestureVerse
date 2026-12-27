"""Futuristic OpenCV HUD renderer for the GestureVerse detection camera."""

from __future__ import annotations

from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np

import config


def _format_gesture_label(gesture: str) -> str:
    return gesture.replace("_", " ").upper()


def _draw_rounded_rect(
    canvas: np.ndarray,
    pt1: Tuple[int, int],
    pt2: Tuple[int, int],
    color: Tuple[int, int, int],
    thickness: int = 1,
    alpha: float = 0.72,
    fill_color: Optional[Tuple[int, int, int]] = None,
) -> None:
    x1, y1 = pt1
    x2, y2 = pt2
    if fill_color is not None:
        overlay = canvas.copy()
        cv2.rectangle(overlay, (x1, y1), (x2, y2), fill_color, -1)
        cv2.addWeighted(overlay, alpha, canvas, 1.0 - alpha, 0, canvas)
    if thickness > 0:
        cv2.rectangle(canvas, (x1, y1), (x2, y2), color, thickness, cv2.LINE_AA)


def _draw_corner_brackets(
    frame: np.ndarray,
    x1: int,
    y1: int,
    x2: int,
    y2: int,
    color: Tuple[int, int, int],
    length: int = 18,
    thickness: int = 2,
) -> None:
    l = min(length, max(6, (x2 - x1) // 4), max(6, (y2 - y1) // 4))
    # Top-left
    cv2.line(frame, (x1, y1), (x1 + l, y1), color, thickness, cv2.LINE_AA)
    cv2.line(frame, (x1, y1), (x1, y1 + l), color, thickness, cv2.LINE_AA)
    # Top-right
    cv2.line(frame, (x2, y1), (x2 - l, y1), color, thickness, cv2.LINE_AA)
    cv2.line(frame, (x2, y1), (x2, y1 + l), color, thickness, cv2.LINE_AA)
    # Bottom-left
    cv2.line(frame, (x1, y2), (x1 + l, y2), color, thickness, cv2.LINE_AA)
    cv2.line(frame, (x1, y2), (x1, y2 - l), color, thickness, cv2.LINE_AA)
    # Bottom-right
    cv2.line(frame, (x2, y2), (x2 - l, y2), color, thickness, cv2.LINE_AA)
    cv2.line(frame, (x2, y2), (x2, y2 - l), color, thickness, cv2.LINE_AA)


class CameraRenderer:
    """Draws 21 hand landmarks, skeleton connections, trails, and live telemetry HUD."""

    def render(
        self,
        frame: np.ndarray,
        hands: List[Dict],
        fps: float,
        ws_clients: int,
        ws_port: int,
        backend_name: str,
        show_landmarks: bool = True,
        show_hud: bool = True,
        mirror: bool = True,
        two_hand: Optional[Dict] = None,
    ) -> np.ndarray:
        canvas = frame.copy()
        h, w = canvas.shape[:2]

        if show_landmarks:
            for hand in hands:
                self._draw_hand(canvas, hand, w, h)
            if two_hand and len(hands) >= 2:
                self._draw_two_hand_link(canvas, hands[0], hands[1], two_hand, w, h)

        if show_hud:
            self._draw_top_bar(canvas, fps, len(hands), ws_clients, ws_port, backend_name, w)
            self._draw_bottom_bar(canvas, hands, mirror, w, h)

        return canvas

    def _draw_hand(self, canvas: np.ndarray, hand: Dict, w: int, h: int) -> None:
        handedness = hand.get("handedness", "Right")
        gesture = hand.get("gesture", "none")
        base_color = config.HAND_COLORS.get(handedness, config.COLORS["cyan"])
        accent_color = config.GESTURE_COLORS.get(gesture, base_color)

        landmarks = hand.get("landmarks", [])
        if len(landmarks) < 21:
            return

        points = [
            (int(lm["x"] * w), int(lm["y"] * h))
            for lm in landmarks
        ]

        # Draw motion trail for swipes and throwing feedback
        trail = hand.get("trail", [])
        if len(trail) >= 2:
            for i in range(1, len(trail)):
                p1 = (int(trail[i - 1]["x"] * w), int(trail[i - 1]["y"] * h))
                p2 = (int(trail[i]["x"] * w), int(trail[i]["y"] * h))
                ratio = i / len(trail)
                thickness = max(1, int(ratio * 4))
                c = tuple(int(ch * (0.35 + 0.65 * ratio)) for ch in accent_color)
                cv2.line(canvas, p1, p2, c, thickness, cv2.LINE_AA)

        # Glow layer for skeleton bones
        glow = canvas.copy()
        for start_idx, end_idx in config.HAND_CONNECTIONS:
            cv2.line(glow, points[start_idx], points[end_idx], base_color, 6, cv2.LINE_AA)
        cv2.addWeighted(glow, 0.25, canvas, 0.75, 0, canvas)

        # Crisp core skeleton lines
        for start_idx, end_idx in config.HAND_CONNECTIONS:
            cv2.line(canvas, points[start_idx], points[end_idx], base_color, 2, cv2.LINE_AA)

        # Draw pinch tether line between thumb tip (#4) and index tip (#8)
        thumb_tip = points[4]
        index_tip = points[8]
        if hand.get("is_pinching"):
            mid = ((thumb_tip[0] + index_tip[0]) // 2, (thumb_tip[1] + index_tip[1]) // 2)
            cv2.line(canvas, thumb_tip, index_tip, config.COLORS["amber"], 3, cv2.LINE_AA)
            cv2.circle(canvas, mid, 16, config.COLORS["amber"], 2, cv2.LINE_AA)
            cv2.circle(canvas, mid, 6, config.COLORS["white"], -1, cv2.LINE_AA)
        elif hand.get("pinch_strength", 0.0) > 0.35:
            cv2.line(canvas, thumb_tip, index_tip, config.COLORS["muted"], 1, cv2.LINE_AA)

        # Draw 21 joints with highlighted fingertips
        for idx, pt in enumerate(points):
            if idx in config.FINGERTIP_INDICES:
                cv2.circle(canvas, pt, 8, accent_color, 2, cv2.LINE_AA)
                cv2.circle(canvas, pt, 4, config.COLORS["white"], -1, cv2.LINE_AA)
            elif idx == 0:
                cv2.circle(canvas, pt, 6, base_color, -1, cv2.LINE_AA)
                cv2.circle(canvas, pt, 10, base_color, 1, cv2.LINE_AA)
            else:
                cv2.circle(canvas, pt, 4, base_color, -1, cv2.LINE_AA)
                cv2.circle(canvas, pt, 2, config.COLORS["white"], -1, cv2.LINE_AA)

        # Bounding reticle & gesture badge above hand
        xs = [p[0] for p in points]
        ys = [p[1] for p in points]
        pad = 18
        x1 = max(6, min(xs) - pad)
        y1 = max(56, min(ys) - pad)
        x2 = min(w - 6, max(xs) + pad)
        y2 = min(h - 56, max(ys) + pad)
        _draw_corner_brackets(canvas, x1, y1, x2, y2, accent_color, length=18, thickness=2)

        conf_pct = int(hand.get("confidence", 0.0) * 100)
        label = f"{handedness.upper()}  |  {_format_gesture_label(gesture)}  {conf_pct}%"
        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.52, 1)
        by1 = max(58, y1 - th - 14)
        bx2 = min(w - 8, x1 + tw + 16)
        _draw_rounded_rect(
            canvas, (x1, by1), (bx2, by1 + th + 10), accent_color, 1, 0.78, config.COLORS["panel_bg"]
        )
        cv2.putText(
            canvas,
            label,
            (x1 + 8, by1 + th + 3),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.52,
            config.COLORS["white"],
            1,
            cv2.LINE_AA,
        )

    def _draw_two_hand_link(
        self,
        canvas: np.ndarray,
        h1: Dict,
        h2: Dict,
        two_hand: Dict,
        w: int,
        h: int,
    ) -> None:
        p1 = (int(h1["palm_center"]["x"] * w), int(h1["palm_center"]["y"] * h))
        p2 = (int(h2["palm_center"]["x"] * w), int(h2["palm_center"]["y"] * h))
        mid = (int(two_hand["midpoint"]["x"] * w), int(two_hand["midpoint"]["y"] * h))
        dist = two_hand["distance"]
        color = (
            config.COLORS["amber"]
            if two_hand.get("both_pinching")
            else config.COLORS["emerald"]
            if two_hand.get("both_open")
            else config.COLORS["blue"]
        )

        # Dashed telemetry line connecting both palms
        segments = 14
        for i in range(0, segments, 2):
            a = i / segments
            b = (i + 1) / segments
            sx = int(p1[0] + (p2[0] - p1[0]) * a)
            sy = int(p1[1] + (p2[1] - p1[1]) * a)
            ex = int(p1[0] + (p2[0] - p1[0]) * b)
            ey = int(p1[1] + (p2[1] - p1[1]) * b)
            cv2.line(canvas, (sx, sy), (ex, ey), color, 2, cv2.LINE_AA)

        cv2.circle(canvas, mid, 12, color, 2, cv2.LINE_AA)
        tag = f"SPAN {dist:.2f}"
        if two_hand.get("both_pinching"):
            tag = f"2H MOVE/ROT/ZOOM  {dist:.2f}"
        elif two_hand.get("both_open"):
            tag = f"CAM ZOOM/ORBIT  {dist:.2f}"
        cv2.putText(
            canvas,
            tag,
            (mid[0] - 46, mid[1] - 18),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.48,
            color,
            1,
            cv2.LINE_AA,
        )

    def _draw_top_bar(
        self,
        canvas: np.ndarray,
        fps: float,
        hand_count: int,
        ws_clients: int,
        ws_port: int,
        backend_name: str,
        w: int,
    ) -> None:
        _draw_rounded_rect(
            canvas, (0, 0), (w, 48), config.COLORS["border"], 0, 0.78, config.COLORS["panel_bg"]
        )
        cv2.line(canvas, (0, 48), (w, 48), config.COLORS["cyan"], 1, cv2.LINE_AA)

        # Title
        cv2.putText(
            canvas,
            "GESTUREVERSE CAM",
            (18, 31),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.68,
            config.COLORS["cyan"],
            2,
            cv2.LINE_AA,
        )
        cv2.putText(
            canvas,
            f"MP:{backend_name.upper()}",
            (255, 30),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.44,
            config.COLORS["muted"],
            1,
            cv2.LINE_AA,
        )

        # Right-side telemetry chips
        ws_active = ws_clients > 0
        ws_color = config.COLORS["emerald"] if ws_active else config.COLORS["amber"]
        ws_text = f"WS :{ws_port}  {ws_clients} LIVE" if ws_active else f"WS :{ws_port}  WAITING"

        hands_color = config.COLORS["cyan"] if hand_count > 0 else config.COLORS["muted"]
        fps_color = (
            config.COLORS["emerald"]
            if fps >= 24
            else config.COLORS["amber"]
            if fps >= 15
            else config.COLORS["coral"]
        )

        cv2.putText(
            canvas,
            f"HANDS {hand_count}/2",
            (w - 430, 30),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.52,
            hands_color,
            1,
            cv2.LINE_AA,
        )
        cv2.putText(
            canvas,
            f"FPS {fps:4.1f}",
            (w - 300, 30),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.52,
            fps_color,
            2,
            cv2.LINE_AA,
        )
        cv2.circle(canvas, (w - 184, 24), 5, ws_color, -1, cv2.LINE_AA)
        cv2.putText(
            canvas,
            ws_text,
            (w - 170, 30),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.48,
            ws_color,
            1,
            cv2.LINE_AA,
        )

    def _draw_bottom_bar(
        self,
        canvas: np.ndarray,
        hands: List[Dict],
        mirror: bool,
        w: int,
        h: int,
    ) -> None:
        y1 = h - 44
        _draw_rounded_rect(
            canvas, (0, y1), (w, h), config.COLORS["border"], 0, 0.78, config.COLORS["panel_bg"]
        )
        cv2.line(canvas, (0, y1), (w, y1), config.COLORS["border"], 1, cv2.LINE_AA)

        if hands:
            parts = []
            for hand in hands:
                g = _format_gesture_label(hand.get("gesture", "none"))
                parts.append(f"{hand['handedness']}: {g}")
            status_text = "   |   ".join(parts)
            status_color = config.COLORS["white"]
        else:
            status_text = "SHOW ONE OR TWO HANDS IN FRONT OF CAMERA"
            status_color = config.COLORS["muted"]

        cv2.putText(
            canvas,
            status_text,
            (18, h - 16),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.52,
            status_color,
            1,
            cv2.LINE_AA,
        )

        hint = f"[Q] Quit  [M] Mirror:{'ON' if mirror else 'OFF'}  [L] Skeleton  [H] HUD"
        (tw, _), _ = cv2.getTextSize(hint, cv2.FONT_HERSHEY_SIMPLEX, 0.44, 1)
        cv2.putText(
            canvas,
            hint,
            (max(18, w - tw - 18), h - 16),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.44,
            config.COLORS["muted"],
            1,
            cv2.LINE_AA,
        )
