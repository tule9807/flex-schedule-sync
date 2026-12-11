@echo off
where node >nul 2>nul
if errorlevel 1 goto web
node "%~dp0serve.cjs" --open
exit /b
:web
start "" "%~dp0index.html"
