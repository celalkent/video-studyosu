@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title Video Stüdyosu
for %%i in ("%~dp0.") do set "KOK=%%~fi"
cd /d "%KOK%"

rem Kurulumun koyduğu Node.js ve Python varsa onlar, yoksa bilgisayardakiler kullanılır
if exist "%KOK%\araclar\node\node.exe" set "PATH=%KOK%\araclar\node;%KOK%\araclar\python;%PATH%"
rem Claude Code buraya kurulur
if exist "%USERPROFILE%\.local\bin\claude.exe" set "PATH=%PATH%;%USERPROFILE%\.local\bin"
set "PYTHONUTF8=1"

where node >nul 2>&1 || goto :kurulmamis
if not exist "%KOK%\node_modules\" goto :kurulmamis

node "%KOK%\scripts\panel-ac.js" --acik-mi
if not errorlevel 1 (
  echo.
  echo   Video Stüdyosu zaten açık; tarayıcıda gösteriliyor.
  node "%KOK%\scripts\panel-ac.js"
  exit /b 0
)

echo.
echo  ============================================================
echo    VİDEO STÜDYOSU
echo.
echo    Sayfa birazdan tarayıcınızda açılacak.
echo    Uygulamayı kullanırken bu pencereyi KAPATMAYIN.
echo    İşiniz bitince bu pencereyi kapatmanız yeterli.
echo  ============================================================
echo.
start "" /b node "%KOK%\scripts\panel-ac.js"
node server.js
echo.
echo   Uygulama kapandı. Beklemediğiniz bir anda kapandıysa yukarıdaki yazıyı okuyun.
pause
exit /b 0

:kurulmamis
echo.
echo   Uygulama bu klasöre henüz kurulmamış.
echo   Önce VideoStudyosuKur.bat dosyasına çift tıklayın.
echo.
pause
exit /b 1
