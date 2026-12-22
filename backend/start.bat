@echo off
chcp 65001 >nul
setlocal
rem Focus API launcher (Windows). Double-click to start the FastAPI backend.
cd /d "%~dp0"
title Focus API - FastAPI backend

rem 1) Pick a Python interpreter: python, then py -3.
set "PY="
python --version >nul 2>nul
if not errorlevel 1 set "PY=python"
if not defined PY (
  py -3 --version >nul 2>nul
  if not errorlevel 1 set "PY=py -3"
)
if not defined PY (
  echo [ERROR] Python not found in PATH ^(neither "python" nor "py -3"^).
  echo         Install Python 3.9+ and tick "Add python.exe to PATH".
  echo         Download: https://www.python.org/downloads/
  pause
  exit /b 1
)

echo Interpreter : %PY%
%PY% --version

rem 2) Install dependencies from requirements.txt only if missing.
%PY% -c "import fastapi, uvicorn" 2>nul
if errorlevel 1 (
  echo [INFO] fastapi/uvicorn missing. Running: %PY% -m pip install -r requirements.txt
  %PY% -m pip install -r requirements.txt
  if errorlevel 1 (
    echo [ERROR] pip install failed. Check network, then run manually:
    echo         %PY% -m pip install -r requirements.txt
    pause
    exit /b 1
  )
)

rem 3) Start uvicorn on all interfaces so emulator (127.0.0.1) and phone (LAN IP) both work.
echo.
echo Backend starting...
echo   Local URL  : http://127.0.0.1:8000
echo   Health     : http://127.0.0.1:8000/api/health
echo   Swagger UI : http://127.0.0.1:8000/docs
echo   LAN access : http://^<your-LAN-IP^>:8000/api/health
echo KEEP THIS WINDOW OPEN while using the mini program. Press Ctrl+C to stop.
echo.

%PY% -m uvicorn main:app --host 0.0.0.0 --port 8000

echo.
echo Backend stopped. Press any key to close.
pause
