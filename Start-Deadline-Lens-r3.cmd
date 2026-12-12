@echo off
cd /d "%~dp0"
node tools\start-live.mjs %*
if errorlevel 1 pause
