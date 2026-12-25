@echo off
cd /d "%~dp0frontend"
echo ==== %date% %time% ==== > "%~dp0dev-log.txt"
node -v >> "%~dp0dev-log.txt" 2>&1
node -e "const p=require('./package.json'),fs=require('fs');process.exit(Object.keys({...p.dependencies,...p.devDependencies}).some(d=>!fs.existsSync('node_modules/'+d))?1:0)"
if errorlevel 1 (
  echo  Installing missing packages, this takes a few minutes...
  call npm install
)
start "Yatra Pulse backend" cmd /k "cd /d "%~dp0" && python -m uvicorn backend.app.main:app --reload --port 8000"
echo.
echo  Yatra Pulse is starting. Your browser will open http://localhost:5173
echo  Keep this window open. Close it to stop the app.
echo.
call npx vite --port 5173 --open >> "%~dp0dev-log.txt" 2>&1
echo App stopped. See dev-log.txt
pause
