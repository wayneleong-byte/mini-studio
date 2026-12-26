@echo off
setlocal
title Start FreeVideo

set "FV=C:\Users\user\FreeVideo"
set "PY=%FV%\envs\page\Scripts\python.exe"
set "FREEVIDEO_HOME=%FV%"

if not exist "%PY%" (
  echo FreeVideo page Python not found:
  echo %PY%
  pause
  exit /b 1
)
if not exist "%FV%\machine.json" (
  echo FreeVideo installation record not found:
  echo %FV%\machine.json
  pause
  exit /b 1
)
if not exist "%FV%\freevideo_engine\page_service.py" (
  echo FreeVideo page service not found:
  echo %FV%\freevideo_engine\page_service.py
  pause
  exit /b 1
)

netstat -ano | findstr /R /C:":8190 .*LISTENING" >nul
if errorlevel 1 (
  echo Starting FreeVideo on port 8190...
  start "FreeVideo" /D "%FV%" cmd /k ""%PY%" -u -m freevideo_engine.page_service --base "%FV%" --port 8190"
) else (
  echo FreeVideo is already listening on port 8190.
)

echo Waiting for FreeVideo at http://127.0.0.1:8190/app/create ...
set /a n=0
:wait
curl.exe -fs --noproxy "*" -o NUL http://127.0.0.1:8190/app/create
if not errorlevel 1 goto open
set /a n+=1
if %n% GEQ 60 goto timeout
ping -n 3 127.0.0.1 >nul
goto wait

:open
start "" http://127.0.0.1:8190/app/create
echo Opened http://127.0.0.1:8190/app/create
echo FreeVideo runs in its own window. Close that window to stop FreeVideo.
ping -n 5 127.0.0.1 >nul
exit /b 0

:timeout
echo FreeVideo did not answer within about 2 minutes.
echo Check the FreeVideo window, then open http://127.0.0.1:8190/app/create yourself.
pause
exit /b 1
