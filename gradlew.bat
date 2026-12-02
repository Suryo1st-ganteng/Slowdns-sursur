@rem VeloxDNS Gradle Wrapper Launcher for Windows
@echo off
setlocal
set DIRNAME=%~dp0
if exist "%DIRNAME%gradle\wrapper\gradle-wrapper.jar" (
  java -Xmx64m -Xms64m -jar "%DIRNAME%gradle\wrapper\gradle-wrapper.jar" %*
) else (
  where gradle >nul 2>nul
  if %ERRORLEVEL% equ 0 (
    gradle %*
  ) else (
    echo Error: gradle-wrapper.jar tidak ditemukan. Buka proyek di Android Studio untuk sinkronisasi Gradle.
    exit /b 1
  )
)
