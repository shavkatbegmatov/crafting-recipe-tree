@echo off
rem ERZ market recorder: administrator sifatida ishga tushiradi (raw socket uchun kerak)
net session >nul 2>&1
if %errorlevel% neq 0 (
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
)
cd /d "%~dp0"
title ERZ market recorder
python recorder.py run
pause
