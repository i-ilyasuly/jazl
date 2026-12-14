#!/usr/bin/env bash
# Medeo Android APK — контейнер ішіндегі жинау скрипті (Cloud Build және жергілікті Docker тексерісі үшін).
# Құпиялар (KEYSTORE_JSON, GOOGLE_MAPS_API_KEY) ешқашан логқа басылмайды.
# Python қолданылмайды (2026-12-14): тек bash, curl, jq, awk, base64 — бот жағымен бірдей ереже.
set -euo pipefail

LOG_FILE="/tmp/medeo-build.log"
: > "$LOG_FILE"
exec 3>&1 4>&2
exec > >(tee -a "$LOG_FILE") 2>&1

SHA="${SHA:-dev}"
BUCKET="${BUCKET:-}"
BUILD_TAG="${BUILD_TAG:-local}"
APK_OBJ="${APK_OBJ:-medeo-apks/Medeo-${SHA}.apk}"
APK_LATEST="${APK_LATEST:-medeo-apks/latest.txt}"
export EAS_BUILD_PROFILE="${EAS_BUILD_PROFILE:-preview}"
export EXPO_PUBLIC_API_URL="${EXPO_PUBLIC_API_URL:-https://medeo-api-595435045772.europe-west3.run.app}"
export EXPO_PUBLIC_DEMO="${EXPO_PUBLIC_DEMO:-1}"
export EXPO_NO_TELEMETRY=1
export CI=1

LOCAL_TEST="${LOCAL_TEST:-0}"
LOCAL_CACHE_DIR="${LOCAL_CACHE_DIR:-/cache}"
KS_FILE="/tmp/medeo-ks.p12"
WORK_ROOT="$(pwd)"

# Cloud Build қадамы жинау аккаунтының токенін метадерек серверінен алады (gcloud керек емес)
gcs_token() {
  curl -fsS --retry 3 --connect-timeout 5 --max-time 15 -H "Metadata-Flavor: Google" \
    "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token" \
    | jq -er '.access_token'
}

gcs_enc() {
  jq -rn --arg s "$1" '$s | @uri'
}

gcs_get() {
  local obj="$1" dst="$2"
  if [ "$LOCAL_TEST" = "1" ]; then
    [ -f "${LOCAL_CACHE_DIR}/${obj}" ] || return 1
    cp "${LOCAL_CACHE_DIR}/${obj}" "$dst"
    return 0
  fi
  [ -n "$BUCKET" ] || return 1
  local tok enc
  tok="$(gcs_token 2>/dev/null)" || return 1
  enc="$(gcs_enc "$obj")"
  curl -fsSL --retry 2 --connect-timeout 15 --max-time 1800 \
    -H "Authorization: Bearer ${tok}" \
    "https://storage.googleapis.com/storage/v1/b/${BUCKET}/o/${enc}?alt=media" \
    -o "$dst"
}

gcs_put() {
  local src="$1" obj="$2" ctype="${3:-application/octet-stream}"
  if [ "$LOCAL_TEST" = "1" ]; then
    mkdir -p "$(dirname "${LOCAL_CACHE_DIR}/${obj}")"
    cp "$src" "${LOCAL_CACHE_DIR}/${obj}"
    return 0
  fi
  [ -n "$BUCKET" ] || return 0
  local tok enc
  tok="$(gcs_token 2>/dev/null)" || return 1
  enc="$(gcs_enc "$obj")"
  # -T файлды ағынмен жібереді (--data-binary бүкіл кэш архивін жадқа жүктеп алатын еді)
  curl -fsS --retry 2 --connect-timeout 15 --max-time 1800 \
    -X POST -T "$src" \
    -H "Authorization: Bearer ${tok}" \
    -H "Content-Type: ${ctype}" \
    "https://storage.googleapis.com/upload/storage/v1/b/${BUCKET}/o?uploadType=media&name=${enc}" >/dev/null
}

stage() {
  local msg="$1"
  echo "▶ ${msg}"
  local tmp="/tmp/medeo-stage.txt"
  printf '%s\n' "$msg" > "$tmp"
  gcs_put "$tmp" "apk-cache/status-${BUILD_TAG}.txt" "text/plain" || true
}

on_exit() {
  local rc=$?
  set +e
  rm -f "$KS_FILE" /tmp/medeo-stage.txt
  # tee буфері толық жазылуы үшін бастапқы fd-ға қайтып, аз кідіреміз
  exec 1>&3 2>&4
  sleep 0.3
  if [ "$rc" -ne 0 ]; then
    echo "❌ Жинау қатемен аяқталды (код ${rc}). Лог жүктелуде…"
    gcs_put "$LOG_FILE" "apk-cache/log-${BUILD_TAG}.txt" "text/plain" || true
  fi
  exit "$rc"
}
trap on_exit EXIT

# ── Ресурстарды машинаның ядросы мен жедел жадына қарай авто-баптау ──
CPUS=$(nproc 2>/dev/null || echo 2)
MEM_MB=$(awk '/^MemTotal:/ { print int($2 / 1024); exit }' /proc/meminfo 2>/dev/null || true)
[[ "${MEM_MB:-}" =~ ^[0-9]+$ ]] || MEM_MB=4096
CG_MAX=$(cat /sys/fs/cgroup/memory.max 2>/dev/null || true)
if [[ "$CG_MAX" =~ ^[0-9]+$ ]] && [ $((CG_MAX / 1048576)) -lt "$MEM_MB" ]; then
  MEM_MB=$((CG_MAX / 1048576))
fi

if [ "$MEM_MB" -ge 20000 ]; then
  GRADLE_XMX="8192m"
  KOTLIN_XMX="4096m"
  NODE_MAX="4096"
  WORKERS=$((CPUS > 16 ? 16 : CPUS))
elif [ "$MEM_MB" -ge 7200 ]; then
  GRADLE_XMX="3072m"
  KOTLIN_XMX="1536m"
  NODE_MAX="2048"
  WORKERS=$((CPUS > 4 ? 4 : CPUS))
else
  GRADLE_XMX="2304m"
  KOTLIN_XMX="1152m"
  NODE_MAX="2048"
  WORKERS=$((CPUS > 2 ? 2 : CPUS))
fi

export NODE_OPTIONS="--max-old-space-size=${NODE_MAX}"
export GRADLE_USER_HOME="${WORK_ROOT}/.gradle"
export CCACHE_DIR="${WORK_ROOT}/.ccache"
export CCACHE_MAXSIZE="2G"
export CCACHE_BASEDIR="${WORK_ROOT}"
export CCACHE_NOHASHDIR="true"
export CCACHE_SLOPPINESS="pch_defines,time_macros"
export NDK_CCACHE="/usr/bin/ccache"
export ANDROID_CCACHE="/usr/bin/ccache"
export CMAKE_C_COMPILER_LAUNCHER="/usr/bin/ccache"
export CMAKE_CXX_COMPILER_LAUNCHER="/usr/bin/ccache"

echo "ℹ Орта: ${CPUS} ядро, ${MEM_MB} МБ RAM | Gradle -Xmx${GRADLE_XMX}, workers=${WORKERS} | Node $(node -v)"
echo "ℹ Режим: profile=${EAS_BUILD_PROFILE}, maps=$([ -n "${GOOGLE_MAPS_API_KEY:-}" ] && echo бар || echo жоқ), versionCode=${MEDEO_VERSION_CODE:-1}"

# ── [1/5] Кэшті қалпына келтіру ──
stage "[1/5] Кэш пен тәуелділіктерді дайындау (коммит ${SHA})"

LOCK_HASH=$(sha256sum package-lock.json | cut -c1-16)
NM_TAR="/tmp/nm.tar.zst"
NM_DIRTY=0
if [ ! -x node_modules/.bin/expo ]; then
  if gcs_get "apk-cache/nm-${LOCK_HASH}.tar.zst" "$NM_TAR" && tar -I "zstd -T0" -xf "$NM_TAR" 2>/dev/null; then
    echo "✓ node_modules кэштен алынды (${LOCK_HASH})"
  else
    echo "ℹ node_modules кэші жоқ — npm ci орындалуда…"
    rm -rf node_modules
    npm ci --no-audit --no-fund
    NM_DIRTY=1
  fi
  rm -f "$NM_TAR"
fi
[ -x node_modules/.bin/expo ] || { rm -rf node_modules && npm ci --no-audit --no-fund && NM_DIRTY=1; }

mkdir -p "$GRADLE_USER_HOME/init.d"
GRADLE_TAR="/tmp/gradle.tar.zst"
GRADLE_EXACT_HIT=0
GRADLE_HIT=0
if gcs_get "apk-cache/gradle-v2-${LOCK_HASH}.tar.zst" "$GRADLE_TAR" && tar -I "zstd -T0" -xf "$GRADLE_TAR" 2>/dev/null; then
  echo "✓ Gradle кэші дәл табылды (${LOCK_HASH})"
  GRADLE_EXACT_HIT=1
  GRADLE_HIT=1
elif gcs_get "apk-cache/gradle-v2-latest.tar.zst" "$GRADLE_TAR" && tar -I "zstd -T0" -xf "$GRADLE_TAR" 2>/dev/null; then
  echo "✓ Негізгі Gradle кэші табылды (жаңартылады)"
  GRADLE_HIT=1
else
  echo "ℹ Gradle кэші жоқ — алғаш рет жиналады (бұл жолы сәл ұзақ, келесілері жылдам)"
fi
rm -f "$GRADLE_TAR"

if [ -f /opt/medeo/maven-mirror.init.gradle ]; then
  cp /opt/medeo/maven-mirror.init.gradle "$GRADLE_USER_HOME/init.d/maven-mirror.init.gradle"
fi

mkdir -p "$CCACHE_DIR"
CC_TAR="/tmp/ccache.tar.zst"
CC_HIT=0
if gcs_get "apk-cache/ccache-v2.tar.zst" "$CC_TAR" && tar -I "zstd -T0" -xf "$CC_TAR" 2>/dev/null; then
  echo "✓ C/C++ (ccache) кэші табылды"
  CC_HIT=1
fi
rm -f "$CC_TAR"
ccache -z >/dev/null 2>&1 || true

# ── [2/5] Android жобасын дайындау (expo prebuild + қолтаңба) ──
stage "[2/5] Android жобасын (prebuild) және қолтаңбаны дайындау"

npx expo prebuild --platform android --clean --no-install

if [ -f /opt/gradle-9.4.1-bin.zip ] && grep -q "gradle-9.4.1-bin.zip" android/gradle/wrapper/gradle-wrapper.properties; then
  sed -i 's|^distributionUrl=.*|distributionUrl=file\\:///opt/gradle-9.4.1-bin.zip|' android/gradle/wrapper/gradle-wrapper.properties
  echo "✓ Жергілікті Gradle 9.4.1 қолданылады"
fi

cat >> android/gradle.properties << EOF

# Medeo Cloud Build баптауы
org.gradle.jvmargs=-Xmx${GRADLE_XMX} -XX:MaxMetaspaceSize=1024m -Dfile.encoding=UTF-8
kotlin.daemon.jvmargs=-Xmx${KOTLIN_XMX}
org.gradle.caching=true
org.gradle.parallel=true
org.gradle.workers.max=${WORKERS}
reactNativeArchitectures=arm64-v8a
EOF

[ -n "${KEYSTORE_JSON:-}" ] || { echo "❌ KEYSTORE_JSON орта айнымалысы берілмеген"; exit 1; }
EXPECTED_SHA1=$(printf '%s' "$KEYSTORE_JSON" | jq -er '.sha1' | tr 'a-f' 'A-F')
( umask 077; printf '%s' "$KEYSTORE_JSON" | jq -er '.p12_b64' | base64 -d > "$KS_FILE" )
KS_PASS=$(printf '%s' "$KEYSTORE_JSON" | jq -er '.pass')
unset KEYSTORE_JSON
[ -s "$KS_FILE" ] || { echo "❌ Қолтаңба кілті ашылмады"; exit 1; }

cat >> android/app/build.gradle << 'GRADLE_EOF'

// Medeo: тұрақты қолтаңба және өсетін versionCode (үстінен орнату және Maps шектеуі үшін)
android {
    def vc = (System.getenv("MEDEO_VERSION_CODE") ?: "1").toInteger()
    defaultConfig {
        versionCode vc
    }
    lint {
        checkReleaseBuilds false
        abortOnError false
    }
    signingConfigs {
        medeoRelease {
            storeFile file(System.getenv("MEDEO_KS_FILE"))
            storePassword System.getenv("MEDEO_KS_PASS")
            keyAlias "medeo"
            keyPassword System.getenv("MEDEO_KS_PASS")
            storeType "PKCS12"
        }
    }
    buildTypes {
        release {
            signingConfig signingConfigs.medeoRelease
        }
    }
}
GRADLE_EOF

# ── [3/5] Gradle :app:assembleRelease ──
stage "[3/5] Қосымшаны жинау (Gradle + Hermes + R8)"

pushd android >/dev/null
chmod +x gradlew
MEDEO_KS_FILE="$KS_FILE" MEDEO_KS_PASS="$KS_PASS" \
  ./gradlew :app:assembleRelease -x lintVitalRelease --no-daemon --build-cache --max-workers="${WORKERS}" --console=plain
unset KS_PASS

# ── [4/5] Қолтаңбаны тексеру және APK-ны бұлтқа сақтау ──
stage "[4/5] Қолтаңбаны тексеру және APK-ны сақтау"

APK="app/build/outputs/apk/release/app-release.apk"
[ -f "$APK" ] || { echo "❌ APK табылмады: $APK"; exit 1; }

APKSIGNER=""
for d in "$ANDROID_HOME/build-tools"/37.* "$ANDROID_HOME/build-tools"/36.* "$ANDROID_HOME/build-tools"/*; do
  [ -x "$d/apksigner" ] && APKSIGNER="$d/apksigner" && break
done
[ -n "$APKSIGNER" ] || { echo "❌ apksigner табылмады"; exit 1; }

"$APKSIGNER" verify --min-sdk-version 24 "$APK" >/dev/null
ACTUAL_SHA1=$("$APKSIGNER" verify --min-sdk-version 24 --print-certs "$APK" \
  | awk '/SHA-1 digest:/ { h = toupper($NF); out=""; for (i=1; i<=length(h); i+=2) out = out (i>1?":":"") substr(h,i,2); print out; exit }')
echo "✓ Қолтаңба SHA-1: ${ACTUAL_SHA1}"
if [ "$ACTUAL_SHA1" != "$EXPECTED_SHA1" ]; then
  echo "❌ Қолтаңба сәйкес емес! Күтілген: ${EXPECTED_SHA1}, нақтысы: ${ACTUAL_SHA1}"
  exit 1
fi

cp "$APK" "${WORK_ROOT}/Medeo-${SHA}.apk"
ls -lh "${WORK_ROOT}/Medeo-${SHA}.apk"
if ! gcs_put "${WORK_ROOT}/Medeo-${SHA}.apk" "$APK_OBJ" "application/vnd.android.package-archive"; then
  echo "❌ APK GCS-ке жүктелмеді"
  exit 1
fi
printf '%s\n' "$APK_OBJ" > /tmp/medeo-latest.txt
gcs_put /tmp/medeo-latest.txt "$APK_LATEST" "text/plain" || echo "⚠ latest.txt жазылмады"
echo "✓ APK сақталды: ${APK_OBJ}"
popd >/dev/null

# ── [5/5] Кэшті жаңарту (қате болса да негізгі жинау сәтті қалады) ──
stage "[5/5] Келесі жинауларды жылдамдату үшін кэш сақталуда"
set +e
ccache -s 2>/dev/null | grep -E "Cacheable|Hits|Misses|Cache size" || true

if [ "$NM_DIRTY" -eq 1 ]; then
  echo "▶ node_modules кэшін сақтау…"
  if tar -I "zstd -T0" -cf /tmp/nm-out.tar.zst node_modules 2>/dev/null; then
    gcs_put /tmp/nm-out.tar.zst "apk-cache/nm-${LOCK_HASH}.tar.zst" && echo "✓ node_modules кэші сақталды"
  fi
  rm -f /tmp/nm-out.tar.zst
fi

if [ "$GRADLE_EXACT_HIT" -eq 0 ]; then
  echo "▶ Gradle кэшін сақтау…"
  rm -rf .gradle/daemon .gradle/.tmp .gradle/notifications .gradle/native 2>/dev/null
  find .gradle -type f \( -name '*.lock' -o -name '*.lck' -o -name 'gc.properties' \) -delete 2>/dev/null
  GRADLE_PATHS=()
  for p in .gradle/caches/modules-2 .gradle/caches/jars-* .gradle/caches/*/transforms .gradle/caches/build-cache-* .gradle/build-cache*; do
    [ -e "$p" ] && GRADLE_PATHS+=("$p")
  done
  if [ "${#GRADLE_PATHS[@]}" -gt 0 ]; then
    if tar -I "zstd -T0" -cf /tmp/gradle-out.tar.zst "${GRADLE_PATHS[@]}" 2>/dev/null; then
      gcs_put /tmp/gradle-out.tar.zst "apk-cache/gradle-v2-${LOCK_HASH}.tar.zst" \
        && gcs_put /tmp/gradle-out.tar.zst "apk-cache/gradle-v2-latest.tar.zst" \
        && echo "✓ Gradle кэші сақталды"
    fi
    rm -f /tmp/gradle-out.tar.zst
  fi
fi

CC_MISSES=$(ccache -s 2>/dev/null | awk '/Misses:/ { print $2; exit }' || echo "")
if [ "$CC_HIT" -eq 0 ] || [ "${CC_MISSES:-0}" -gt 0 ]; then
  echo "▶ C/C++ (ccache) кэшін сақтау…"
  if tar -I "zstd -T0" -cf /tmp/ccache-out.tar.zst .ccache 2>/dev/null; then
    gcs_put /tmp/ccache-out.tar.zst "apk-cache/ccache-v2.tar.zst" && echo "✓ C/C++ кэші сақталды"
  fi
  rm -f /tmp/ccache-out.tar.zst
fi

stage "Дайын: Medeo-${SHA}.apk"
echo "✅ Жинау толық аяқталды"
