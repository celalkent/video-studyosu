@echo off
setlocal EnableExtensions DisableDelayedExpansion
chcp 65001 >nul
title Video Stüdyosu - Kurulum

rem ============================================================================
rem  Video Stüdyosu tek tık kurulum (Windows 10/11, 64 bit)
rem  Kaynak: https://github.com/celalkent/video-studyosu
rem
rem  Ne yapar?
rem   1. Uygulamayı GitHub'dan C:\VideoStudyosu klasörüne indirir
rem   2. Node.js ve Python'u yalnız bu klasörün içine koyar (sisteme kurmaz)
rem   3. Gerekli paketleri yükler, giriş şifresi üretir, masaüstüne kısayol koyar
rem  Yeniden çalıştırmak uygulamayı günceller: eski sürümün dosyaları silinir; videolar, ayarlar ve şifre kalır.
rem  Paneldeki Güncelle düğmesi de bu dosyayı çalıştırır (VS_GUNCELLE=1, VS_KLASOR=kurulum klasörü).
rem  İlerleme ayrı bir pencerede görünür; o açılamazsa bu siyah pencerede sürer.
rem  Uygulama klasörünün içinden çalıştırılırsa indirme yapmaz, o klasörü kurar.
rem ============================================================================

set "DEPO=https://github.com/celalkent/video-studyosu"
set "SAYFA=https://celalkent.github.io/video-studyosu/"
if not defined VS_KAYNAK set "VS_KAYNAK=%DEPO%/archive/refs/heads/main.zip"

set "NODE_SURUM=26.15.1"
set "NODE_OZET=d2547f11d5f9b9d227c73ae32ce7c47ea9acfdf1fe77421268909c5e0c37de1e"
set "PY_SURUM=3.15.3"
set "PY_OZET=eab0df8436d8edef599d8fabdc24364698441c26e066aa8428d29dba0c6de7b4"

set "SYS=%SystemRoot%\System32"
set "PS=%SYS%\WindowsPowerShell\v1.0\powershell.exe"
set "ESKI_PATH=%PATH%"
set "PATH=%SYS%;%SystemRoot%;%SYS%\WindowsPowerShell\v1.0"
set "HATA="

set "YEREL="
if exist "%~dp0package.json" if exist "%~dp0server.js" set "YEREL=1"
rem Kurulu klasörün içinden çift tıklandı: kendi üzerine yazmasın diye kopyası çalışır ve o klasörü günceller
if defined YEREL if not exist "%~dp0.git" if exist "%~dp0araclar\dosyalar.json" (
  for %%i in ("%~dp0.") do set "VS_KLASOR=%%~fi"
  copy /y "%~f0" "%TEMP%\VideoStudyosuKur.bat" >nul
  set "PATH=%ESKI_PATH%"
  start "Video Stüdyosu" cmd /c ""%TEMP%\VideoStudyosuKur.bat"" & exit /b 0
)

rem --- Kurulum penceresi --------------------------------------------------------
rem Siyah pencere yerine ilerleme çubuklu pencere açılır (scripts\tepsi, Windows'un kendi derleyicisiyle oluşturulur).
rem O pencere bu dosyayı gizli yeniden çalıştırır (VS_PENCERE=1). Açılamazsa kurulum burada, siyah pencerede sürer.
set "CSC=%SystemRoot%\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
if defined VS_PENCERE goto :basla
if defined VS_SESSIZ goto :basla
if not exist "%CSC%" goto :basla
echo.
echo   Kurulum penceresi açılıyor...
set "PEN=%TEMP%\VideoStudyosu-pencere"
if not defined VS_PENCERE_KAYNAK set "VS_PENCERE_KAYNAK=%SAYFA%tepsi"
if exist "%PEN%\" rmdir /s /q "%PEN%" 2>nul
if not exist "%PEN%\" mkdir "%PEN%" 2>nul
if defined YEREL (
  copy /y "%~dp0scripts\tepsi\*" "%PEN%\" >nul 2>&1
) else (
  "%SYS%\curl.exe" -fsL --connect-timeout 15 --max-time 60 -o "%PEN%\VideoStudyosu.cs" "%VS_PENCERE_KAYNAK%/VideoStudyosu.cs" -o "%PEN%\simge.ico" "%VS_PENCERE_KAYNAK%/simge.ico" 2>nul
)
if not exist "%PEN%\VideoStudyosu.cs" goto :basla
if not exist "%PEN%\simge.ico" goto :basla
"%CSC%" /nologo /codepage:65001 /target:winexe /optimize+ "/win32icon:%PEN%\simge.ico" "/resource:%PEN%\simge.ico,simge.ico" "/out:%PEN%\VideoStudyosu-Kurulum.exe" "%PEN%\VideoStudyosu.cs" >"%PEN%\derleme.txt" 2>&1
if not exist "%PEN%\VideoStudyosu-Kurulum.exe" goto :basla
start "" /wait "%PEN%\VideoStudyosu-Kurulum.exe" --dene 2>nul || goto :basla
set "PATH=%ESKI_PATH%"
start "" "%PEN%\VideoStudyosu-Kurulum.exe" --kur "%~f0" & exit /b 0

:basla
echo.
echo  ============================================================
if defined VS_GUNCELLE (echo    VİDEO STÜDYOSU GÜNCELLENİYOR) else echo    VİDEO STÜDYOSU KURULUMU
echo  ============================================================
echo.
if defined VS_GUNCELLE (
  echo   Videolarınız, ayarlarınız ve şifreniz yerinde kalır.
  echo   Bitince program kendiliğinden açılır. Bu pencereyi kapatmayın.
) else (
  echo   Her şey kendiliğinden yapılır. İnternet hızınıza göre
  echo   10-20 dakika sürebilir. Bu pencereyi kapatmayın.
)
echo.

rem --- Bilgisayar uygun mu? ---------------------------------------------------
if /i "%PROCESSOR_ARCHITECTURE%"=="x86" if not defined PROCESSOR_ARCHITEW6432 (
  set "HATA=Bu bilgisayarın Windows'u 32 bit. Uygulama 64 bit Windows 10 ya da 11 ister."
  goto :hata
)
if not exist "%SYS%\curl.exe" goto :eskiwindows
if not exist "%SYS%\tar.exe" goto :eskiwindows

rem --- Nereye kurulacak? ------------------------------------------------------
if defined YEREL (
  for %%i in ("%~dp0.") do set "KOK=%%~fi"
) else if defined VS_KLASOR (
  set "KOK=%VS_KLASOR%"
) else (
  set "KOK=%SystemDrive%\VideoStudyosu"
)
if exist "%KOK%\" goto :klasorvar
mkdir "%KOK%" 2>nul
if not exist "%KOK%\" set "KOK=%LOCALAPPDATA%\VideoStudyosu"
if not exist "%KOK%\" mkdir "%KOK%" 2>nul
if not exist "%KOK%\" (
  set "HATA=Kurulum klasörü oluşturulamadı: %KOK%"
  goto :hata
)
rem Klasörde şifre ve anahtarlar durur: yalnız bu Windows kullanıcısı ve yöneticiler açabilsin
set "SID="
for /f "tokens=2 delims=," %%s in ('whoami /user /fo csv /nh') do set "SID=%%~s"
if defined SID icacls "%KOK%" /inheritance:r /grant:r "*S-1-5-18:(OI)(CI)F" "*S-1-5-32-544:(OI)(CI)F" "*%SID%:(OI)(CI)F" >nul 2>&1
:klasorvar
echo   Kurulum klasörü: %KOK%
if defined VS_PENCERE echo @@KLASOR %KOK%
echo.
set "ARAC=%KOK%\araclar"
set "INEN=%ARAC%\inen"
if not exist "%INEN%\" mkdir "%INEN%" 2>nul
if not exist "%INEN%\" (
  set "HATA=Klasöre yazılamıyor: %KOK%"
  goto :hata
)

rem --- Uygulama açık mı? ------------------------------------------------------
rem Güncelle düğmesine basılınca panel birkaç saniyede kapanır; kapanması beklenir
set "BEKLE=0"
if defined VS_GUNCELLE set "BEKLE=40"
"%PS%" -NoProfile -Command "$k = $env:ARAC + '\'; for ($i = 0; Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.Path -and $_.Path.StartsWith($k, 'OrdinalIgnoreCase') }; $i++) { if ($i -ge [int]$env:BEKLE) { exit 7 }; Start-Sleep 1 }"
if "%ERRORLEVEL%"=="7" (
  set "HATA=Video Stüdyosu şu an açık. Saatin yanındaki simgesine sağ tıklayıp Programı Kapat deyin (siyah penceresi varsa onu kapatın), sonra bu dosyaya yeniden çift tıklayın."
  goto :hata
)

rem --- 1. Uygulama ------------------------------------------------------------
echo  [1/6] Uygulama
if defined YEREL (
  echo        Bu klasördeki dosyalar kullanılacak.
  goto :node
)
set "HATA=Uygulama indirilemedi. İnternet bağlantınızı kontrol edip yeniden deneyin."
call :indir "%VS_KAYNAK%" "%INEN%\uygulama.zip" || goto :hata
set "HATA=Uygulama dosyaları açılamadı."
if exist "%INEN%\yeni\" rmdir /s /q "%INEN%\yeni"
mkdir "%INEN%\yeni"
"%SYS%\tar.exe" -xf "%INEN%\uygulama.zip" -C "%INEN%\yeni" --strip-components=1 || goto :hata
if not exist "%INEN%\yeni\scripts\yerlestir.js" goto :hata
del "%INEN%\uygulama.zip" >nul 2>&1

rem --- 2. Node.js -------------------------------------------------------------
:node
echo  [2/6] Node.js %NODE_SURUM%
set "VAR="
if exist "%ARAC%\node\surum.txt" set /p VAR=<"%ARAC%\node\surum.txt"
if "%VAR%"=="%NODE_SURUM%" (
  echo        Zaten hazır.
  goto :yerlestir
)
set "HATA=Node.js indirilemedi. İnternet bağlantınızı kontrol edip yeniden deneyin."
call :indir "https://nodejs.org/dist/v%NODE_SURUM%/node-v%NODE_SURUM%-win-x64.zip" "%INEN%\node.zip" || goto :hata
call :dogrula "%INEN%\node.zip" "%NODE_OZET%" || goto :hata
set "HATA=Node.js dosyaları açılamadı."
if not defined YEREL >"%ARAC%\guncelleme-yarim" echo 1
if exist "%ARAC%\node\" rmdir /s /q "%ARAC%\node"
mkdir "%ARAC%\node"
"%SYS%\tar.exe" -xf "%INEN%\node.zip" -C "%ARAC%\node" --strip-components=1 || goto :hata
if not exist "%ARAC%\node\node.exe" goto :hata
>"%ARAC%\node\surum.txt" echo %NODE_SURUM%
del "%INEN%\node.zip" >nul 2>&1

rem --- Yeni sürüm yerine konur, eskisinin dosyaları silinir -------------------
rem Buradan sonra yarıda kalırsa Baslat.bat kurulumu yeniden başlatır (guncelleme-yarim)
:yerlestir
if defined YEREL goto :python
set "HATA=Yeni sürümün dosyaları yerine konamadı. Antivirüs engelliyor olabilir; %KOK% klasörünü izinli listeye ekleyip yeniden deneyin."
>"%ARAC%\guncelleme-yarim" echo 1
"%ARAC%\node\node.exe" "%INEN%\yeni\scripts\yerlestir.js" "%INEN%\yeni" "%KOK%" || goto :hata
rmdir /s /q "%INEN%\yeni"

rem --- 3. Python --------------------------------------------------------------
:python
echo  [3/6] Python %PY_SURUM%
set "VAR="
if exist "%ARAC%\python\surum.txt" set /p VAR=<"%ARAC%\python\surum.txt"
if "%VAR%"=="%PY_SURUM%" (
  echo        Zaten hazır.
  goto :vcredist
)
set "HATA=Python indirilemedi. İnternet bağlantınızı kontrol edip yeniden deneyin."
call :indir "https://api.nuget.org/v3-flatcontainer/python/%PY_SURUM%/python.%PY_SURUM%.nupkg" "%INEN%\python.zip" || goto :hata
call :dogrula "%INEN%\python.zip" "%PY_OZET%" || goto :hata
set "HATA=Python dosyaları açılamadı."
if exist "%ARAC%\python\" rmdir /s /q "%ARAC%\python"
if exist "%INEN%\python\" rmdir /s /q "%INEN%\python"
mkdir "%INEN%\python"
"%SYS%\tar.exe" -xf "%INEN%\python.zip" -C "%INEN%\python" || goto :hata
if not exist "%INEN%\python\tools\python.exe" goto :hata
move "%INEN%\python\tools" "%ARAC%\python" >nul || goto :hata
>"%ARAC%\python\surum.txt" echo %PY_SURUM%
rmdir /s /q "%INEN%\python"
del "%INEN%\python.zip" >nul 2>&1

rem --- Microsoft Visual C++ (video motoru ister; çoğu bilgisayarda vardır) -----
:vcredist
if exist "%SYS%\msvcp140.dll" if exist "%SYS%\vcruntime140.dll" if exist "%SYS%\vcruntime140_1.dll" goto :paketler
echo        Microsoft Visual C++ eksik, kuruluyor.
echo        Windows izin sorarsa "Evet" deyin.
set "HATA=Microsoft Visual C++ kurulamadı. Windows izin sorduğunda Evet deyip yeniden deneyin."
call :indir "https://aka.ms/vs/17/release/vc_redist.x64.exe" "%INEN%\vc_redist.x64.exe" || goto :hata
"%PS%" -NoProfile -Command "if ((Get-AuthenticodeSignature -LiteralPath ($env:INEN + '\vc_redist.x64.exe')).Status -ne 'Valid') { exit 1 }" || goto :hata
start "" /wait "%INEN%\vc_redist.x64.exe" /install /passive /norestart
if not exist "%SYS%\msvcp140.dll" goto :hata
del "%INEN%\vc_redist.x64.exe" >nul 2>&1

rem --- 4. Paketler ------------------------------------------------------------
:paketler
set "PATH=%ARAC%\node;%ARAC%\python;%ARAC%\python\Scripts;%PATH%"
set "PYTHONUTF8=1"
cd /d "%KOK%"
echo  [4/6] Paketler (en uzun adım, birkaç dakika sürer)
set "HATA=Python paketleri yüklenemedi. İnternet bağlantınızı kontrol edip yeniden deneyin."
"%ARAC%\python\python.exe" -m pip install --disable-pip-version-check --no-warn-script-location --quiet -r "%KOK%\requirements.txt" || goto :hata
fc /b "%KOK%\package-lock.json" "%ARAC%\kurulu-paketler.json" >nul 2>&1
if not errorlevel 1 if exist "%KOK%\node_modules\" (
  echo        Paketler zaten güncel.
  goto :motor
)
set "HATA=Uygulama paketleri yüklenemedi. Antivirüs engelliyor olabilir; %KOK% klasörünü izinli listeye ekleyip yeniden deneyin."
call npm ci --no-audit --no-fund --loglevel=error || goto :hata
copy /y "%KOK%\package-lock.json" "%ARAC%\kurulu-paketler.json" >nul

rem --- 5. Arayüz ve video motoru ----------------------------------------------
:motor
echo  [5/6] Arayüz ve video motoru
set "HATA=Arayüz hazırlanamadı."
call npm run build --silent -- --logLevel error || goto :hata
set "HATA=Video motorunun tarayıcısı indirilemedi. İnternet bağlantınızı kontrol edip yeniden deneyin."
node -e "require('@remotion/renderer').ensureBrowser().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); })" || goto :hata

rem --- 6. Ayarlar ve kısayollar -----------------------------------------------
echo  [6/6] Ayarlar ve masaüstü kısayolu
set "HATA=Ayar dosyası hazırlanamadı."
node "%KOK%\scripts\ilk-ayar.js" || goto :hata
if exist "%ARAC%\guncelleme-yarim" del "%ARAC%\guncelleme-yarim"
rem Siyah penceresiz açan program (scripts\tepsi) Windows'un kendi derleyicisiyle burada oluşturulur.
rem Derlenemez ya da Windows çalıştırmazsa kısayol pencereli Baslat.bat'ı açar.
set "TEPSI=%KOK%\scripts\tepsi"
if exist "%CSC%" "%CSC%" /nologo /codepage:65001 /target:winexe /optimize+ "/win32icon:%TEPSI%\simge.ico" "/resource:%TEPSI%\simge.ico,simge.ico" "/out:%INEN%\VideoStudyosu.exe" "%TEPSI%\VideoStudyosu.cs" >"%INEN%\tepsi.txt" 2>&1
if exist "%INEN%\VideoStudyosu.exe" start "" /wait "%INEN%\VideoStudyosu.exe" --dene && move /y "%INEN%\VideoStudyosu.exe" "%KOK%\VideoStudyosu.exe" >nul 2>&1
if exist "%INEN%\VideoStudyosu.exe" del "%INEN%\VideoStudyosu.exe" >nul 2>&1
set "AC=Baslat.bat"
if exist "%KOK%\VideoStudyosu.exe" set "AC=VideoStudyosu.exe"
if not defined VS_KISAYOLSUZ "%PS%" -NoProfile -Command "$m = [Environment]::GetFolderPath('Desktop'); $w = New-Object -ComObject WScript.Shell; $ek = 'Video Stüdyosu - Ek Özellikler'; $l = @(, @('Video Stüdyosu', $env:AC, 137)); if ($env:AC -like '*.exe') { Remove-Item -LiteralPath (Join-Path $m ($ek + '.lnk')) -ErrorAction SilentlyContinue } else { $l += , @($ek, 'EkOzellikler.bat', 21) }; foreach ($x in $l) { $s = $w.CreateShortcut((Join-Path $m ($x[0] + '.lnk'))); $s.TargetPath = Join-Path $env:KOK $x[1]; $s.WorkingDirectory = $env:KOK; $s.IconLocation = $(if ($x[1] -like '*.exe') { $s.TargetPath + ',0' } else { 'imageres.dll,' + $x[2] }); $s.Save() }"
if errorlevel 1 echo        Kısayol konulamadı; uygulamayı %KOK%\%AC% dosyasıyla açabilirsiniz.

echo.
echo  ============================================================
if defined VS_GUNCELLE (echo    GÜNCELLEME TAMAM) else echo    KURULUM TAMAM
echo  ============================================================
echo.
rem Kurulum penceresi şifreyi kendisi gösterir; günlüğüne yazılmasın
if not defined VS_PENCERE if not defined VS_GUNCELLE if exist "%KOK%\Giris-Bilgileri.txt" type "%KOK%\Giris-Bilgileri.txt"
echo.
echo   Bundan sonra masaüstündeki "Video Stüdyosu" simgesine çift tıklayın.
echo.
if defined VS_SESSIZ exit /b 0
rem Programı kurulum penceresi açar
if defined VS_PENCERE exit /b 0
echo   Uygulama şimdi açılıyor...
set "PATH=%ESKI_PATH%"
set "GUNCELLENDI=%VS_GUNCELLE%"
set "VS_GUNCELLE="
set "VS_KLASOR="
if "%AC%"=="Baslat.bat" goto :pencereli
if defined GUNCELLENDI (start "" "%KOK%\VideoStudyosu.exe" --guncellendi & exit /b 0)
start "" "%KOK%\VideoStudyosu.exe"
echo.
echo   Giriş bilgilerinizi not aldıysanız bu pencereyi kapatabilirsiniz.
echo   Program saatin yanındaki yeşil simgede çalışır; kapatmak için ona sağ tıklayın.
echo.
pause
exit /b 0
:pencereli
start "Video Stüdyosu" cmd /c ""%KOK%\Baslat.bat""
if defined GUNCELLENDI exit /b 0
echo.
echo   Giriş bilgilerinizi not aldıysanız BU pencereyi kapatabilirsiniz.
echo   Yeni açılan "Video Stüdyosu" penceresini KAPATMAYIN: o kapanırsa program da kapanır.
echo.
pause
exit /b 0

rem ============================================================================
:indir
rem %1 adres, %2 hedef dosya
"%SYS%\curl.exe" -fL --retry 5 --retry-delay 3 --retry-connrefused --connect-timeout 30 -# -o "%~2" "%~1"
exit /b %ERRORLEVEL%

:dogrula
rem %1 dosya, %2 beklenen SHA-256: inen dosya bozuk ya da değiştirilmişse kurulum durur
set "OZET="
for /f "skip=1 delims=" %%h in ('certutil -hashfile "%~1" SHA256') do if not defined OZET set "OZET=%%h"
if /i "%OZET: =%"=="%~2" exit /b 0
set "HATA=İnen dosya bozuk çıktı ve silindi. Yeniden deneyin."
del "%~1" >nul 2>&1
exit /b 1

:eskiwindows
set "HATA=Windows sürümünüz çok eski. Ayarlar - Windows Update bölümünden güncelleyip yeniden deneyin."

:hata
if not defined VS_PENCERE goto :hatayaz
echo @@HATA %HATA%
exit /b 1
:hatayaz
echo.
echo  ------------------------------------------------------------
echo    KURULUM TAMAMLANAMADI
echo.
echo    %HATA%
echo.
if defined VS_GUNCELLE (echo    Masaüstündeki Video Stüdyosu simgesine çift tıklayın; güncelleme kaldığı yerden sürer.) else echo    Bu dosyaya yeniden çift tıklarsanız biten adımlar atlanır.
echo    Yardım: %SAYFA%#sorun
echo  ------------------------------------------------------------
echo.
if not defined VS_SESSIZ pause
exit /b 1
