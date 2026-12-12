@echo off
cd /d "%~dp0"
node tools\open-offline.mjs --demo
if errorlevel 1 pause
