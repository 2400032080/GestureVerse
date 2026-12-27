"""Real-time asyncio WebSocket broadcast server running in a dedicated thread."""

from __future__ import annotations

import asyncio
import json
import logging
import threading
import time
from typing import Any, Dict, Optional, Set

import websockets

import config

logger = logging.getLogger("gestureverse.ws")

try:
    from websockets.asyncio.server import serve as ws_serve
except ImportError:  # Legacy websockets fallback
    ws_serve = websockets.serve


class GestureWebSocketServer:
    """Broadcasts live hand telemetry JSON frames to all connected 3D clients."""

    def __init__(self, host: str = config.WS_HOST, port: int = config.WS_PORT) -> None:
        self.host = host
        self.port = port
        self._clients: Set[Any] = set()
        self._loop: Optional[asyncio.AbstractEventLoop] = None
        self._thread: Optional[threading.Thread] = None
        self._ready = threading.Event()
        self._stop_event: Optional[asyncio.Event] = None
        self._startup_error: Optional[Exception] = None
        self._latest_payload: Optional[str] = None
        self._send_signal: Optional[asyncio.Event] = None
        self._lock = threading.Lock()
        self._client_count = 0

    @property
    def client_count(self) -> int:
        with self._lock:
            return self._client_count

    @property
    def url(self) -> str:
        return f"ws://{self.host}:{self.port}"

    def start(self, timeout: float = 5.0) -> None:
        """Start the WebSocket server in a background daemon thread."""
        if self._thread and self._thread.is_alive():
            return
        self._ready.clear()
        self._startup_error = None
        self._thread = threading.Thread(
            target=self._run_loop, name="GestureWS-Thread", daemon=True
        )
        self._thread.start()
        self._ready.wait(timeout=timeout)
        if self._startup_error is not None:
            raise self._startup_error

    def stop(self) -> None:
        """Gracefully stop the WebSocket server and close all connections."""
        if self._loop and self._stop_event and not self._loop.is_closed():
            self._loop.call_soon_threadsafe(self._stop_event.set)
            if self._send_signal:
                self._loop.call_soon_threadsafe(self._send_signal.set)
        if self._thread:
            self._thread.join(timeout=3.0)
            self._thread = None

    def broadcast(self, payload: Dict[str, Any]) -> None:
        """Queue the newest telemetry frame (dropping stale unsent frames for low latency)."""
        if self._loop is None or self._send_signal is None or self._loop.is_closed():
            return
        try:
            serialized = json.dumps(payload, separators=(",", ":"))
        except (TypeError, ValueError) as exc:
            logger.debug("Skipping unserializable payload: %s", exc)
            return

        with self._lock:
            self._latest_payload = serialized
        self._loop.call_soon_threadsafe(self._send_signal.set)

    def _run_loop(self) -> None:
        self._loop = asyncio.new_event_loop()
        asyncio.set_event_loop(self._loop)
        self._stop_event = asyncio.Event()
        self._send_signal = asyncio.Event()
        try:
            self._loop.run_until_complete(self._serve_forever())
        except Exception as exc:
            self._startup_error = exc
            logger.error("WebSocket server error: %s", exc)
            self._ready.set()
        finally:
            try:
                pending = asyncio.all_tasks(self._loop)
                for task in pending:
                    task.cancel()
                if pending:
                    self._loop.run_until_complete(
                        asyncio.gather(*pending, return_exceptions=True)
                    )
            finally:
                self._loop.close()

    async def _serve_forever(self) -> None:
        async with ws_serve(
            self._handle_client,
            self.host,
            self.port,
            ping_interval=15,
            ping_timeout=15,
            max_queue=8,
        ):
            logger.info("WebSocket server listening on %s", self.url)
            self._ready.set()
            broadcaster = asyncio.create_task(self._broadcast_loop())
            assert self._stop_event is not None
            await self._stop_event.wait()
            broadcaster.cancel()
            try:
                await broadcaster
            except asyncio.CancelledError:
                pass

    async def _broadcast_loop(self) -> None:
        assert self._send_signal is not None
        assert self._stop_event is not None
        while not self._stop_event.is_set():
            await self._send_signal.wait()
            self._send_signal.clear()

            with self._lock:
                message = self._latest_payload
                self._latest_payload = None

            if not message or not self._clients:
                continue

            dead_clients = []
            for ws in list(self._clients):
                try:
                    await ws.send(message)
                except Exception:
                    dead_clients.append(ws)

            if dead_clients:
                for ws in dead_clients:
                    self._clients.discard(ws)
                with self._lock:
                    self._client_count = len(self._clients)

    async def _handle_client(self, ws: Any) -> None:
        self._clients.add(ws)
        with self._lock:
            self._client_count = len(self._clients)
        remote = getattr(ws, "remote_address", "client")
        logger.info("Client connected: %s (total=%d)", remote, self._client_count)

        # Send handshake info immediately
        hello = {
            "type": "hello",
            "app": "GestureVerse Camera",
            "version": config.PROTOCOL_VERSION,
            "supported_gestures": config.SUPPORTED_GESTURES,
            "max_hands": config.MAX_NUM_HANDS,
            "timestamp": time.time(),
        }
        try:
            await ws.send(json.dumps(hello))
            async for raw_msg in ws:
                try:
                    msg = json.loads(raw_msg)
                except Exception:
                    continue
                if msg.get("type") == "ping":
                    pong = {
                        "type": "pong",
                        "client_ts": msg.get("client_ts"),
                        "server_ts": time.time() * 1000.0,
                    }
                    await ws.send(json.dumps(pong))
        except Exception:
            pass
        finally:
            self._clients.discard(ws)
            with self._lock:
                self._client_count = len(self._clients)
            logger.info("Client disconnected: %s (total=%d)", remote, self._client_count)
