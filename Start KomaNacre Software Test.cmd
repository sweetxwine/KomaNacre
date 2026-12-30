@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -STA -ExecutionPolicy RemoteSigned -File "%~dp0desktop.ps1" -SoftwareRendering
if errorlevel 1 pause
