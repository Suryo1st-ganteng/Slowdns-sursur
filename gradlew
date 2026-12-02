#!/bin/sh
# VeloxDNS Gradle Wrapper Launcher
set -e
APP_HOME=$(cd "$(dirname "$0")" && pwd -P)

if [ -f "$APP_HOME/gradle/wrapper/gradle-wrapper.jar" ]; then
  exec java -Xmx64m -Xms64m -jar "$APP_HOME/gradle/wrapper/gradle-wrapper.jar" "$@"
elif command -v gradle >/dev/null 2>&1; then
  exec gradle "$@"
else
  echo "Error: gradle-wrapper.jar tidak ditemukan dan gradle global tidak terpasang."
  echo "Buka proyek di Android Studio atau jalankan: gradle wrapper"
  exit 1
fi
