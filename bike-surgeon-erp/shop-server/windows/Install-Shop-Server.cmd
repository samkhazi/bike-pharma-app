@echo off
rem Bike Surgeon shop server: double-click on the shop server PC (Windows 11). It asks for administrator rights once.
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
pause
