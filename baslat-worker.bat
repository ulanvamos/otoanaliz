@echo off
title OtoAnaliz Camoufox Worker (Port 8001)
cd /d "%~dp0worker"
.venv\Scripts\python.exe run.py
pause
