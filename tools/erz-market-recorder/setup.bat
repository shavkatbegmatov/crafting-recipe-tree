@echo off
rem ERZ market recorder: birinchi sozlash - saytdagi token va Windows'ga kirganda avtomatik ishga tushish.
rem Ikki marta bosing. Administrator huquqi so'raladi (raw socket va Task Scheduler vazifasi uchun).
rem Boshqa sayt manzili: setup.bat https://api.example.uz
net session >nul 2>&1
if %errorlevel% neq 0 (
    if "%~1"=="" (
        powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    ) else (
        powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -ArgumentList '%~1' -Verb RunAs"
    )
    exit /b
)
cd /d "%~dp0"
title ERZ market recorder - sozlash / setup
set "URL=https://api.erz-online.uz"
if not "%~1"=="" set "URL=%~1"

python --version >nul 2>&1
if %errorlevel% neq 0 (
    echo Python topilmadi. python.org dan Python 3.10+ ni o'rnating, "Add python.exe to PATH" ni belgilang.
    echo Python not found. Install Python 3.10+ from python.org and tick "Add python.exe to PATH".
    pause
    exit /b 1
)
python -c "import sys; sys.exit(0 if sys.version_info >= (3, 10) else 1)"
if %errorlevel% neq 0 (
    echo Python 3.10 yoki yangisi kerak / Python 3.10+ is required:
    python --version
    pause
    exit /b 1
)

echo.
echo [1/2] Saytdagi tokenni kiriting: erz-online.uz - Market - Recorder ulanishi.
echo       Paste the token from the site. Kiritilgan matn ko'rinmaydi / input is hidden.
echo       Tokenni nusxalang va Enter bosing - joylash shart emas, clipboard'dan olinadi.
echo       Copy the token and press Enter - no need to paste, it is taken from the clipboard.
python recorder.py site-config --url %URL%
if %errorlevel% neq 0 (
    pause
    exit /b 1
)

echo.
echo [2/2] Windows'ga kirganda avtomatik ishga tushish / start automatically at logon
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-autostart.ps1"
if %errorlevel% neq 0 (
    pause
    exit /b 1
)
rem Qayta sozlashda yangi token bilan ishlashi uchun qayta yoqiladi
powershell -NoProfile -Command "Stop-ScheduledTask -TaskName 'ERZ Market Recorder' -ErrorAction SilentlyContinue; Start-ScheduledTask -TaskName 'ERZ Market Recorder'"

echo.
echo Tayyor! O'yinda biror habda marketni oching - narxlar saytda bir daqiqa ichida ko'rinadi.
echo Done! Open the market at a hub in the game - prices appear on the site within a minute.
echo Log: %~dp0data\logs\recorder.log
pause
