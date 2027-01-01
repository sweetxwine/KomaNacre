@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -STA -ExecutionPolicy RemoteSigned -File "%~dp0KomaNacre.ps1" -SoftwareRendering
if errorlevel 1 pause
