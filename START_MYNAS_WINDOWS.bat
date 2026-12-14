@echo off
title MyNAS - Your Private Cloud (One-Click Local Launcher)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-local-windows.ps1"
pause
