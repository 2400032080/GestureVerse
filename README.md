# GestureVerse — AI-Powered 3D Hand Gesture Controller

GestureVerse is a real-time AI hand gesture control system made of **two independent applications** communicating over **WebSockets**:

1. **Application 1 — Gesture Detection Camera (`backend/`)**  
   Python + OpenCV + MediaPipe application that accesses your laptop webcam, detects up to **two hands simultaneously (21 landmarks each)** with independent **Left/Right** distinction, recognizes static and dynamic gestures, renders a futuristic OpenCV telemetry HUD, and streams normalized hand data over WebSocket (`ws://127.0.0.1:8765`).

2. **Application 2 — 3D Virtual Playground (`frontend/`)**  
   React + Vite + Three.js (**React Three Fiber** + Drei) futuristic 3D arena featuring procedural studio reflections, glowing portal arches, expanding floor pulse waves, ambient sparkles, burst particles, shockwave rings, interactive floating 3D objects, articulated 3D virtual hands, and a modern glassmorphic dashboard UI.

> **Real-time camera data only:** No mock hand data or simulated gestures are used anywhere in the application. The 3D virtual hands appear only when real hands are detected by your webcam.

---

## Architecture

```text
Webcam Video (OpenCV)
        │
        ▼
MediaPipe Hand Tracking (max_num_hands=2, 21 landmarks/hand)
        │   (Supports both Tasks API HandLandmarker and legacy Solutions API)
        ▼
Gesture Recognizer (scale-invariant + smoothing + swipe velocity + Left/Right disambiguation)
        │
        ▼  JSON over WebSocket  (ws://127.0.0.1:8765)
React 3D Virtual Playground (React Three Fiber + Three.js)
        ├── Articulated 3D Virtual Hands (explicit Left/Right binding + Two-Hand Bridge)
        ├── Interactive Objects (cube, sphere, ring, crystal, knot, capsule, astral core, beacon)
        ├── Visual FX (procedural studio reflections, wireframes, particle bursts, shockwave rings)
        └── Glassmorphic Dashboard HUD (status, latency, FPS, Left/Right pills, 2-hand status, inspector)
```

---

## Folder Structure

```text
GestureVerse/
├── README.md
├── start_gestureverse.bat              # Launches both apps in separate Windows terminals
├── .gitignore
├── backend/                            # Application 1: Gesture Detection Camera
│   ├── requirements.txt
│   ├── models/
│   │   └── hand_landmarker.task        # Official MediaPipe HandLandmarker model (7.8 MB)
│   ├── config.py                       # Ports, thresholds, colors, 21-point skeleton topology
│   ├── hand_tracker.py                 # Unified MediaPipe tracker (auto-downloads if missing)
│   ├── gesture_recognizer.py           # Scale-invariant gestures + swipes + 2-hand metrics
│   ├── ws_server.py                    # Non-blocking async WebSocket broadcast server
│   ├── renderer.py                     # Futuristic OpenCV HUD overlay
│   ├── main.py                         # CLI entry point with camera retry & error handling
│   └── tests/
│       ├── test_gesture_recognizer.py
│       └── test_ws_server.py
└── frontend/                           # Application 2: 3D Virtual Playground
    ├── package.json
    ├── vite.config.js
    ├── vercel.json                     # SPA rewrite config for Vercel
    ├── .env.example                    # Optional VITE_WS_URL configuration
    ├── index.html
    └── src/
        ├── main.jsx
        ├── index.css                   # Glassmorphic dark neon cyan & purple theme
        ├── App.jsx
        ├── hooks/
        │   └── useGestureSocket.js     # Auto-reconnecting WS hook + RTT latency + watchdog
        ├── utils/
        │   └── gestureEngine.js        # Normalized → 3D world mapping & object presets
        └── components/
            ├── ErrorBoundary.jsx
            ├── FuturisticStage.jsx     # Grid arena, portal arch, pulse rings, pylons, shadows
            ├── ParticleField.jsx       # Ambient dust, pooled bursts & shockwave rings
            ├── HandCursor.jsx          # Independent Left/Right 3D hands + TwoHandBridge
            ├── InteractiveObjects.jsx  # Grab, throw, vortex, push, rotate, 2-hand transform
            ├── Scene3D.jsx             # Studio Environment, lighting, shadows, OrbitControls
            └── DashboardHUD.jsx        # Live telemetry, Left/Right pills, inspector & controls
```

---

## Gesture Controls

| Gesture | Action in 3D Virtual Playground |
| :--- | :--- |
| **Pinch** (thumb + index) | Grab the nearest object with a golden magnetic tether, move it in 3D, and **release while moving to throw it** |
| **Two-Hand Pinch** (both hands) | Simultaneously **moves** (midpoint), **rotates** (tilt angle & depth diff), and **zooms/scales** (palm span) the selected object with dual glowing tethers |
| **Two Open Palms** | Smoothly **zooms** and **orbits** the 3D camera |
| **Pointing** (index only) | Projects a green laser ray and **selects** the pointed/nearby object |
| **Open Palm** (all fingers up) | Creates a subtle **force push** field pushing nearby objects away |
| **Fist** (all fingers curled) | Creates a **gravity vortex** pulling nearby objects toward your hand |
| **Peace Sign** (index + middle) | Smoothly **rotates** the selected object using your hand roll |
| **Thumbs Up** | Triggers a **celebration pulse wave**, levitating objects with fireworks and shockwaves |
| **Swipe Left / Right / Up / Down** | Fires a **directional impulse wave** with neon shockwave ring across the arena |

You can also drag with your **mouse** to orbit/zoom the camera, click any 3D object to select it, spawn new shapes from the Arena Controls panel, toggle gravity/zero-G, or hide the HUD for a full-screen 3D view.

---

## Local Installation & Execution

### Prerequisites
- **Python 3.10 – 3.13** (with webcam access)
- **Node.js 18+** and **npm**

### 1. Backend Setup (Gesture Detection Camera)
```powershell
cd backend
pip install -r requirements.txt
```
> `backend/models/hand_landmarker.task` is included in this repository. If removed, the tracker automatically re-downloads it on startup.

### 2. Frontend Setup (3D Virtual Playground)
```powershell
cd frontend
npm install
```

### 3. Run Both Applications (Two Separate Windows)
On Windows, double-click **`start_gestureverse.bat`**, or launch manually:

**Terminal 1 — Gesture Detection Camera (Python)**
```powershell
cd backend
python main.py
```
Optional CLI flags: `--camera 1`, `--port 8765`, `--width 1280 --height 720`, `--no-mirror`, `--headless`, `--model-path path/to/model.task`.  
Preview window shortcuts: `Q`/`ESC` Quit · `M` Mirror · `L` Skeleton · `H` HUD.

**Terminal 2 — 3D Virtual Playground (React + Vite)**
```powershell
cd frontend
npm run dev
```
Open **http://127.0.0.1:5173** in your browser.

---

## Vercel Frontend Deployment

The React + Vite frontend (`frontend/`) is ready for Vercel hosting:
- **Framework Preset:** `Vite`
- **Root Directory:** `frontend`
- **Install Command:** `npm install`
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **SPA Routing:** Configured via `frontend/vercel.json`
- **Environment Variable (optional):** `VITE_WS_URL` (see `frontend/.env.example`)

### Important Architecture Limitation (HTTPS Cloud ↔ Local Webcam)
- The **Python backend requires direct access to your laptop webcam via OpenCV** and runs a local WebSocket server (`ws://127.0.0.1:8765`). It **cannot** read your laptop camera from a cloud server.
- When the frontend is hosted on **Vercel over `https://`**, modern browsers block **mixed content** connections from `https://` pages to insecure local `ws://127.0.0.1:8765` WebSockets.
- **For live webcam + 3D gesture control:** Run both apps locally (`python backend/main.py` + `npm run dev` at `http://127.0.0.1:5173`).
- **For remote/deployed testing:** Expose your local WebSocket through a secure **`wss://`** tunnel (e.g., Cloudflare Tunnel or ngrok) and set `VITE_WS_URL` or enter the `wss://...` URL via the gear icon in the dashboard header.
- Without a live camera stream, the deployed Vercel site still renders the full interactive 3D playground with mouse orbit/selection, spawning, gravity toggle, and visual effects — with zero mock hand data.

---

## Automated Tests & Build Checks

```powershell
# Python gesture recognition, Left/Right disambiguation & WebSocket integration tests
python -m pytest backend/tests -v

# Frontend production build
cd frontend
npm run build
```

---

## Troubleshooting

- **Webcam fails to open:** Close other apps using the camera (Zoom, Teams, browser tabs), check OS camera privacy permissions, or try `python main.py --camera 1`.
- **Dashboard shows `RECONNECTING…`:** Confirm `backend/main.py` is running locally on port `8765`, or check the endpoint via the top-right gear icon.
- **Dashboard on Vercel shows `Local Camera Notice`:** Expected behavior due to HTTPS mixed-content rules; run the frontend locally at `http://127.0.0.1:5173` for direct local webcam control, or configure a `wss://` endpoint.
- **MediaPipe model missing offline:** Place `hand_landmarker.task` in `backend/models/hand_landmarker.task`.
- **Low FPS:** Try `python main.py --width 640 --height 480`.
