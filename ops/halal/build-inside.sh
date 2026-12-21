#!/usr/bin/env bash
# Halal Damu Android APK — Cloud Build контейнері ішіндегі жинау (mobile/ бумасында іске қосылады).
# Құпиялар (keystore, Maps кілті) ешқашан логқа басылмайды.
set -euo pipefail

LOG=/tmp/halal-build.log; : > "$LOG"
exec 3>&1 4>&2
exec > >(tee -a "$LOG") 2>&1

: "${SHA:?}" "${BUCKET:?}" "${BUILD_TAG:?}" "${VERSION_CODE:?}" "${EXPECTED_SHA1:?}"
export CI=1 EXPO_NO_TELEMETRY=1
ROOT="$(pwd)"; KS=/tmp/halal-ks

token() { curl -fsS --retry 3 --max-time 15 -H "Metadata-Flavor: Google" \
  "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token" | jq -er .access_token; }
enc() { jq -rn --arg s "$1" '$s|@uri'; }
gcs_get() { curl -fsSL --retry 2 --max-time 1800 -H "Authorization: Bearer $(token)" \
  "https://storage.googleapis.com/storage/v1/b/${BUCKET}/o/$(enc "$1")?alt=media" -o "$2"; }
gcs_put() { curl -fsS --retry 2 --max-time 1800 -X POST -T "$1" -H "Authorization: Bearer $(token)" \
  -H "Content-Type: ${3:-application/octet-stream}" \
  "https://storage.googleapis.com/upload/storage/v1/b/${BUCKET}/o?uploadType=media&name=$(enc "$2")" >/dev/null; }
stage() { echo "▶ $1"; printf '%s\n' "$1" > /tmp/stage; gcs_put /tmp/stage "halal-cache/status-${BUILD_TAG}.txt" text/plain || true; }

on_exit() {
  local rc=$?; set +e
  rm -f "$KS"
  exec 1>&3 2>&4; sleep 0.3
  [ "$rc" -eq 0 ] || gcs_put "$LOG" "halal-cache/log-${BUILD_TAG}.txt" text/plain
  exit "$rc"
}
trap on_exit EXIT

CPUS=$(nproc); MEM_MB=$(awk '/^MemTotal:/ {print int($2/1024); exit}' /proc/meminfo)
if [ "$MEM_MB" -ge 20000 ]; then XMX=8192m; KXMX=4096m; WORKERS=$((CPUS>16?16:CPUS))
elif [ "$MEM_MB" -ge 7200 ]; then XMX=3072m; KXMX=1536m; WORKERS=$((CPUS>4?4:CPUS))
else XMX=2304m; KXMX=1152m; WORKERS=2; fi
export GRADLE_USER_HOME="${ROOT}/.gradle"

stage "[1/4] Тәуелділіктер (коммит ${SHA})"
HASH=$(sha256sum package-lock.json | cut -c1-16)
if gcs_get "halal-cache/gradle-${HASH}.tar.zst" /tmp/g.tzst 2>/dev/null && tar -I "zstd -T0" -xf /tmp/g.tzst; then
  echo "✓ Gradle кэші табылды"; GRADLE_HIT=1
else GRADLE_HIT=0; fi
rm -f /tmp/g.tzst
npm ci --no-audit --no-fund
mkdir -p "$GRADLE_USER_HOME/init.d"
cp /opt/medeo/maven-mirror.init.gradle "$GRADLE_USER_HOME/init.d/" 2>/dev/null || true

stage "[2/4] Android жобасы (prebuild)"
[ -n "${GOOGLE_MAPS_ANDROID_KEY:-}" ] || { echo "❌ GOOGLE_MAPS_ANDROID_KEY берілмеген"; exit 1; }
npx expo prebuild --platform android --clean --no-install
if [ -f /opt/gradle-9.4.1-bin.zip ] && grep -q "gradle-9.4.1-bin.zip" android/gradle/wrapper/gradle-wrapper.properties; then
  sed -i 's|^distributionUrl=.*|distributionUrl=file\\:///opt/gradle-9.4.1-bin.zip|' android/gradle/wrapper/gradle-wrapper.properties
fi
cat >> android/gradle.properties <<P

org.gradle.jvmargs=-Xmx${XMX} -XX:MaxMetaspaceSize=1024m -Dfile.encoding=UTF-8
kotlin.daemon.jvmargs=-Xmx${KXMX}
org.gradle.caching=true
org.gradle.workers.max=${WORKERS}
reactNativeArchitectures=arm64-v8a
P
cat >> android/app/build.gradle <<'G'

// Halal Damu: тұрақты релиз қолтаңбасы және өсетін versionCode
android {
    defaultConfig { versionCode((System.getenv("VERSION_CODE") ?: "1").toInteger()) }
    lint { checkReleaseBuilds false; abortOnError false }
    signingConfigs {
        halalRelease {
            storeFile file("/tmp/halal-ks")
            storePassword System.getenv("ANDROID_KEYSTORE_PASS")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASS")
            storeType "PKCS12"
        }
    }
    buildTypes { release { signingConfig signingConfigs.halalRelease } }
}
G
[ -n "${ANDROID_KEYSTORE_B64:-}" ] || { echo "❌ ANDROID_KEYSTORE_B64 берілмеген"; exit 1; }
( umask 077; printf '%s' "$ANDROID_KEYSTORE_B64" | base64 -d > "$KS" ); unset ANDROID_KEYSTORE_B64

stage "[3/4] Gradle assembleRelease"
( cd android && chmod +x gradlew && ./gradlew :app:assembleRelease -x lintVitalRelease --no-daemon --build-cache --max-workers="$WORKERS" --console=plain )

stage "[4/4] Қолтаңбаны тексеру және сақтау"
APK=android/app/build/outputs/apk/release/app-release.apk
[ -f "$APK" ] || { echo "❌ APK табылмады"; exit 1; }
SIGNER=$(ls "$ANDROID_HOME"/build-tools/*/apksigner | tail -1)
GOT=$("$SIGNER" verify --min-sdk-version 24 --print-certs "$APK" | awk '/SHA-1 digest:/ {print tolower($NF); exit}')
WANT=$(printf '%s' "$EXPECTED_SHA1" | tr -d ':' | tr 'A-F' 'a-f')
[ "$GOT" = "$WANT" ] || { echo "❌ Қолтаңба сәйкес емес (күтілген ${WANT}, шыққаны ${GOT})"; exit 1; }
gcs_put "$APK" "halal-apks/HalalDamu-${SHA}.apk" application/vnd.android.package-archive
printf 'halal-apks/HalalDamu-%s.apk\n' "$SHA" > /tmp/latest
gcs_put /tmp/latest halal-apks/latest.txt text/plain
stage "Дайын: HalalDamu-${SHA}.apk"

set +e
if [ "$GRADLE_HIT" -eq 0 ]; then
  find .gradle -type f \( -name '*.lock' -o -name 'gc.properties' \) -delete 2>/dev/null
  tar -I "zstd -T0" -cf /tmp/g.tzst .gradle/caches/modules-2 .gradle/caches/build-cache-* 2>/dev/null \
    && gcs_put /tmp/g.tzst "halal-cache/gradle-${HASH}.tar.zst" && echo "✓ Gradle кэші сақталды"
fi
exit 0
