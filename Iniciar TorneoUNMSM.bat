@echo off
chcp 65001 >nul
title Torneo UNMSM - Predicciones y Liga (localhost:8030)
setlocal
cd /d "%~dp0"
set PYTHONDONTWRITEBYTECODE=1
set VENV_PY=%LOCALAPPDATA%\TorneoUNMSM\venv\Scripts\python.exe

if not exist "%VENV_PY%" (
  echo [!] Entorno Python no encontrado en %VENV_PY%
  pause
  exit /b 1
)

echo ==============================================================
echo   Torneo UNMSM - Liga y Predicciones (Saldo Virtual)
echo   Abriendo http://localhost:8030 ...
echo   (Si inicializas una BD nueva, define ADMIN_EMAIL y ADMIN_PASSWORD en entorno)
echo   (Los codigos OTP locales aparecen en esta consola y en pantalla)
echo ==============================================================

start "" cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:8030"
"%VENV_PY%" -m uvicorn backend.main:app --host 127.0.0.1 --port 8030 --reload
endlocal
