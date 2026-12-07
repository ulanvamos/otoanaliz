@echo off
title OtoAnaliz Baslatici
start "OtoAnaliz Camoufox Worker" "%~dp0baslat-worker.bat"
cd /d "%~dp0web"
call npm.cmd run dev
pause
