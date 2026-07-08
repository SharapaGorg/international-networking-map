@echo off
REM Обёртка чтобы запускать двойным кликом или командой: run
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run.ps1"
