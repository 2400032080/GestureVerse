@echo off
title GestureVerse Launcher
echo ============================================================
echo   GestureVerse - AI-Powered 3D Hand Gesture Controller
echo ============================================================
echo.
echo Launching Application 1: Gesture Detection Camera (Python)...
start "GestureVerse Camera (Python)" cmd /k "cd /d "%~dp0backend" && python main.py"

timeout /t 2 /nobreak >nul

echo Launching Application 2: 3D Virtual Playground (React + Vite)...
start "GestureVerse 3D Playground (Web)" cmd /k "cd /d "%~dp0frontend" && npm run dev"

timeout /t 3 /nobreak >nul
start "" "http://127.0.0.1:5173"
echo.
echo Both applications launched in separate windows!
echo Close those terminal windows or press Q in the camera window to stop.
