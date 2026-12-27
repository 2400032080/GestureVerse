"""Integration test for the real-time GestureWebSocketServer."""

from __future__ import annotations

import asyncio
import json
import socket
import sys
from pathlib import Path

import websockets

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from ws_server import GestureWebSocketServer


def _free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def test_ws_handshake_ping_and_broadcast():
    port = _free_port()
    server = GestureWebSocketServer(host="127.0.0.1", port=port)
    server.start(timeout=5.0)
    try:
        async def run_client() -> None:
            async with websockets.connect(server.url) as ws:
                hello = json.loads(await asyncio.wait_for(ws.recv(), timeout=3.0))
                assert hello["type"] == "hello"
                assert hello["max_hands"] == 2
                assert "pinch" in hello["supported_gestures"]

                await ws.send(json.dumps({"type": "ping", "client_ts": 42.5}))
                pong = json.loads(await asyncio.wait_for(ws.recv(), timeout=3.0))
                assert pong["type"] == "pong"
                assert pong["client_ts"] == 42.5

                server.broadcast(
                    {
                        "type": "frame",
                        "seq": 7,
                        "fps": 29.8,
                        "camera_status": "active",
                        "hands": [],
                        "two_hand": None,
                    }
                )
                frame = json.loads(await asyncio.wait_for(ws.recv(), timeout=3.0))
                assert frame["type"] == "frame"
                assert frame["seq"] == 7
                assert frame["fps"] == 29.8
                assert frame["hands"] == []

        asyncio.run(run_client())
    finally:
        server.stop()
