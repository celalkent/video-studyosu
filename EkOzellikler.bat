@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title Video Stüdyosu - Ek Özellikler
for %%i in ("%~dp0.") do set "KOK=%%~fi"
cd /d "%KOK%"
if exist "%KOK%\araclar\node\node.exe" set "PATH=%KOK%\araclar\node;%KOK%\araclar\python;%PATH%"
set "PATH=%PATH%;%USERPROFILE%\.local\bin"
set "PYTHONUTF8=1"
where node >nul 2>&1 || goto :kurulmamis
if not exist "%KOK%\node_modules\" goto :kurulmamis

:menu
cls
echo.
echo  ============================================================
echo    EK ÖZELLİKLER (hepsi isteğe bağlı)
echo  ============================================================
echo.
echo    1  Claude bağla
echo       Senaryolar çok daha iyi olur. Ücretli Claude aboneliği ister.
echo.
echo    2  Konuşma tanıma
echo       "Videodan Üret" videoda söylenenleri anlar. Ücretsiz, 0,6-1,3 GB iner.
echo.
echo    3  Yapay zekâ ile görüntü üretimi
echo       "Tarih Tanığı" için gerekir. Ücretsiz, 37 GB iner.
echo       En az 6 GB bellekli NVIDIA ekran kartı şart.
echo.
echo    4  ElevenLabs ses anahtarı gir
echo       Daha doğal sesler. Ücretli.
echo.
echo    0  Çıkış
echo.
choice /c 12340 /n /m "   Bir sayıya basın: "
if errorlevel 5 exit /b 0
if errorlevel 4 goto :elevenlabs
if errorlevel 3 goto :gorsel
if errorlevel 2 goto :konusma

:claude
echo.
where claude.exe >nul 2>&1 && goto :claudegiris
echo   Claude Code kuruluyor (Anthropic'in resmî kurulumu)...
curl -fsSL https://claude.ai/install.cmd -o "%TEMP%\claude-kur.cmd" || goto :olmadi
cmd /c ""%TEMP%\claude-kur.cmd""
del "%TEMP%\claude-kur.cmd" >nul 2>&1
where claude.exe >nul 2>&1 || goto :olmadi
:claudegiris
echo   Tarayıcı açılacak: Claude hesabınızla giriş yapıp izin verin, sonra buraya dönün.
echo.
claude.exe auth login || goto :olmadi
goto :oldu

:konusma
echo.
node scripts\setup-whisper.js || goto :olmadi
goto :oldu

:gorsel
echo.
echo   37 GB inecek; saatler sürebilir. Yarıda kesilirse yeniden seçince kaldığı yerden sürer.
choice /c EH /n /m "   Başlasın mı? (E: evet, H: hayır) "
if errorlevel 2 goto :menu
node scripts\setup-resim.js || goto :olmadi
goto :oldu

:elevenlabs
echo.
echo   Anahtar sayfası: https://elevenlabs.io/app/settings/api-keys
echo.
node scripts\ilk-ayar.js --elevenlabs || goto :olmadi
goto :oldu

:oldu
echo.
echo   Tamam. Video Stüdyosu açıksa kapatıp yeniden açın (saatin yanındaki simgeye sağ tıklayın: Programı Kapat).
echo.
pause
goto :menu

:olmadi
echo.
echo   Tamamlanamadı; nedeni yukarıda yazar. Aynı sayıya yeniden basarsanız kaldığı yerden sürer.
echo   Yardım: https://celalkent.github.io/video-studyosu/#sorun
echo.
pause
goto :menu

:kurulmamis
echo.
echo   Uygulama bu klasöre henüz kurulmamış.
echo   Önce VideoStudyosuKur.bat dosyasına çift tıklayın.
echo.
pause
exit /b 1
