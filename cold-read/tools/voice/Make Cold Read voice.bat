@echo off
title Cold Read voice generator
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0cold_read_voice.ps1"
echo.
pause
