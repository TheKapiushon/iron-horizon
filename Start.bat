@echo off
setlocal enabledelayedexpansion
title Iron Horizon - Tactical Combat Engine Launcher

:: Ensure working directory is the script directory with space safety
cd /d "%~dp0"

echo ================================================================
echo           IRON HORIZON - VEHICLE COMBAT SIMULATION ENGINE       
echo      Supports: Start.bat  /  Start.bat test (30 Suites)  /  clean
echo ================================================================
echo.

:: 1. Check Node.js installation
where node >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo [FATAL ERROR] Node.js is not installed or not found in system PATH.
    echo Please install Node.js v18 or v20 LTS from https://nodejs.org
    echo Restart this terminal or double-click Start.bat after installing.
    echo.
    pause
    exit /b 1
)

:: 2. Check npm installation
where npm >nul 2>nul
if %ERRORLEVEL% neq 0 (
    echo [FATAL ERROR] npm is not installed or not found in system PATH.
    echo Please ensure the Node.js package manager is installed properly.
    echo.
    pause
    exit /b 1
)

:: 3. Delegate to Unified Launcher Orchestrator
:: Supports: Start.bat, Start.bat clean, Start.bat --headless / test
node scripts/launcher_prep.js %*
set LAUNCH_ERR=%ERRORLEVEL%

if %LAUNCH_ERR% neq 0 (
    echo.
    echo [EXECUTION FAILED] Launcher pipeline encountered an error [Exit Code: %LAUNCH_ERR%].
    echo Please review the diagnostic log above.
    pause
    exit /b %LAUNCH_ERR%
)

exit /b 0
