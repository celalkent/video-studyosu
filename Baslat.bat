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

if exist "%KOK%\araclar\guncelleme-yarim" goto :yarim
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
set "DENEME=0"
:calistir
node server.js
rem 75: panel güncelleme için kendini kapattı, kurulum başka pencerede sürüyor
if errorlevel 75 if not errorlevel 76 exit /b 0
rem 1: beklenmeyen hata; en çok 3 kez yeniden açılır
if errorlevel 1 if not errorlevel 2 if %DENEME% LSS 3 (
  set /a DENEME+=1 >nul
  echo.
  echo   Program beklenmedik biçimde kapandı, yeniden açılıyor...
  "%SystemRoot%\System32\timeout.exe" /t 3 /nobreak >nul
  goto :calistir
)
echo.
echo   Uygulama kapandı. Beklemediğiniz bir anda kapandıysa nedeni yukarıda ve şu dosyada yazar:
echo   %KOK%\data\son-hata.txt
pause
exit /b 0

:yarim
echo.
echo   Yarım kalan güncelleme tamamlanıyor...
copy /y "%KOK%\VideoStudyosuKur.bat" "%TEMP%\VideoStudyosuKur.bat" >nul
set "VS_KLASOR=%KOK%"
set "VS_GUNCELLE=1"
start "Video Stüdyosu" cmd /c ""%TEMP%\VideoStudyosuKur.bat"" & exit /b 0

:kurulmamis
echo.
echo   Uygulama bu klasöre henüz kurulmamış.
echo   Önce VideoStudyosuKur.bat dosyasına çift tıklayın.
echo.
pause
exit /b 1
