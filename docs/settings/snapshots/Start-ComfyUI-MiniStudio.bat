@echo off
setlocal
title Start ComfyUI and Mini Studio

set "COMFY_DIR=C:\Users\user\ComfyUI_windows_portable"
set "STUDIO_DIR=C:\Users\user\mini-studio"
set "NODE=C:\Program Files\nodejs\node.exe"
set "NEXT_JS=%STUDIO_DIR%\node_modules\next\dist\bin\next"

if not exist "%COMFY_DIR%\run_nvidia_gpu.bat" (
  echo ComfyUI launcher not found:
  echo %COMFY_DIR%\run_nvidia_gpu.bat
  pause
  exit /b 1
)
if not exist "%STUDIO_DIR%\package.json" (
  echo Mini Studio not found:
  echo %STUDIO_DIR%
  pause
  exit /b 1
)
if not exist "%NODE%" (
  echo Node not found:
  echo %NODE%
  pause
  exit /b 1
)
if not exist "%NEXT_JS%" (
  echo Next.js not found:
  echo %NEXT_JS%
  pause
  exit /b 1
)
if not exist "%STUDIO_DIR%\lan-proxy.mjs" (
  echo lan-proxy.mjs not found:
  echo %STUDIO_DIR%\lan-proxy.mjs
  pause
  exit /b 1
)

netstat -ano | findstr /R /C:":8188 .*LISTENING" >nul
if errorlevel 1 (
  echo Starting ComfyUI...
  start "ComfyUI" /D "%COMFY_DIR%" cmd /k run_nvidia_gpu.bat
) else (
  echo ComfyUI is already listening on port 8188.
)

rem If an old Mini Studio Next server is holding port 3000, free it for lan-proxy.
powershell -NoProfile -Command "$ids = @(Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique); foreach ($id in $ids) { $p = Get-CimInstance Win32_Process -Filter \"ProcessId=$id\"; if ($p -and $p.CommandLine -match 'mini-studio' -and $p.CommandLine -match 'next' -and $p.CommandLine -notmatch 'lan-proxy') { Stop-Process -Id $id -Force -ErrorAction SilentlyContinue; Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'mini-studio' -and $_.CommandLine -match 'next dev' -and $_.CommandLine -match 'port 3000' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue } } }"

netstat -ano | findstr /R /C:":3001 .*LISTENING" >nul
if errorlevel 1 (
  echo Starting Mini Studio on port 3001...
  start "Mini Studio" /D "%STUDIO_DIR%" cmd /k ""%NODE%" "%NEXT_JS%" dev --hostname 127.0.0.1 --port 3001"
) else (
  echo Mini Studio is already listening on port 3001.
)

netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul
if errorlevel 1 (
  echo Starting Mini Studio proxy on port 3000...
  start "Mini Studio proxy" /D "%STUDIO_DIR%" cmd /k ""%NODE%" lan-proxy.mjs"
) else (
  echo Port 3000 is already listening.
)

echo Waiting for Mini Studio and ComfyUI proxy at http://127.0.0.1:3000 ...
set /a n=0
:wait
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri http://127.0.0.1:3000/api/comfyui/system_stats -TimeoutSec 3; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if not errorlevel 1 goto open
set /a n+=1
if %n% GEQ 90 goto timeout
timeout /t 2 /nobreak >nul
goto wait

:open
start "" http://localhost:3000
echo Opened http://localhost:3000
echo ComfyUI runs in its own window. Close that window to stop ComfyUI.
echo Close the Mini Studio and proxy windows to stop Mini Studio.
timeout /t 4 /nobreak >nul
exit /b 0

:timeout
echo Mini Studio did not connect to ComfyUI within about 3 minutes.
echo Check the Mini Studio and proxy windows, then open http://localhost:3000 yourself.
pause
exit /b 1