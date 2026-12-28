@echo off
setlocal
pushd "%~dp0" || exit /b 1
set "WORK=%TEMP%\Noesis-icon-%RANDOM%-%RANDOM%-%RANDOM%"
mkdir "%WORK%" || exit /b 1
"%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /optimize+ /platform:x64 /target:winexe /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:Microsoft.CSharp.dll /win32icon:packaging\icon.ico /resource:packaging\icon.ico,Noesis.ico /out:"%WORK%\DesktopIcon.exe" tools\DesktopIcon.cs
if errorlevel 1 goto fail
"%WORK%\DesktopIcon.exe"
set "RESULT=%errorlevel%"
del "%WORK%\DesktopIcon.exe"
rmdir "%WORK%"
popd
exit /b %RESULT%
:fail
echo The shortcut was not changed. You can select packaging\icon.ico manually.
rmdir "%WORK%"
popd
pause
exit /b 1
