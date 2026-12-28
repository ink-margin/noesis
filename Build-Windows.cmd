@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "NODE_EXE=node.exe"
if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
"%NODE_EXE%" tools\windows.cjs
set "RESULT=%errorlevel%"
if not "%RESULT%"=="0" echo Build incomplete. See README.md. Nothing has been installed.
popd
pause
exit /b %RESULT%
