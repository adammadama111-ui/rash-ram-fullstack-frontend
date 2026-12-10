@echo off
cd /d "%~dp0backend"
where node >nul 2>nul || (echo Install Node.js 24 first. & pause & exit /b 1)
if not exist .env copy .env.example .env >nul
call npm ci || (pause & exit /b 1)
echo Open http://localhost:3000 in your browser. Keep this window open.
call npm start
pause
