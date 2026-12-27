#!/usr/bin/env bash
# Halal Damu Android APK — терминал-боттың «🕌 Halal APK» батырмасы.
# Бастапқы код: i-ilyasuly/halaldamubot (mobile/). Жинау: momyn-t1 жобасындағы Cloud Build.
# Бот контейнерінде Python/Java жоқ: тек bash, coreutils, git, curl, jq, gcloud.
#   bash ops/halal-apk.sh         — соңғы коммиттің APK-сы (бұлтта дайын болса бірден жібереді)
#   bash ops/halal-apk.sh last    — соңғы дайын APK
#   bash ops/halal-apk.sh force   — қайта жинау
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
CMD="${1:-build}"
PROJECT="${HALAL_PROJECT:-momyn-t1}"
REGION="${HALAL_REGION:-europe-west3}"
REPO_URL="${HALAL_REPO:-https://github.com/i-ilyasuly/halaldamubot.git}"
# mobile/ әлі main-ге қосылмаған; қосылғаннан кейін мұны main-ге ауыстырамыз.
BRANCH="${HALAL_BRANCH:-claude/gracious-lovelace-bvwbi6}"
BUCKET="${PROJECT}_cloudbuild"
# Релиз сертификатының ашық SHA-1 ізі (Maps кілті осыған шектелген).
SHA1="0D:62:30:13:4C:DA:A8:5C:41:32:24:DE:A2:13:B9:EA:10:8D:52:ED"
WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
export CLOUDSDK_CORE_PROJECT="$PROJECT"

say() { printf '%s\n' "$*"; }
die() { printf '❌ %s\n' "$*"; exit 1; }
BOT_SA="$(gcloud config get-value account 2>/dev/null || true)"
need_setup() {
  say "❌ Боттың ${PROJECT} жобасында құқығы жетпейді."
  say "Бір рет, Google Cloud → Cloud Shell ішінде мына команданы орындаңыз:"
  say "bash <(curl -fsSL https://raw.githubusercontent.com/i-ilyasuly/jazl/main/ops/halal/setup.sh) ${BOT_SA}"
  exit 1
}

gcloud storage buckets describe "gs://${BUCKET}" >/dev/null 2>"$WORK/err" || need_setup

deliver() { # $1=gs://… 
  local out="${TMPDIR:-/tmp}/$(basename "$1")"
  gcloud storage cp "$1" "$out" --quiet >/dev/null 2>"$WORK/err" || die "APK бұлттан жүктелмеді: $(tail -n 1 "$WORK/err")"
  [ "$(head -c 2 "$out")" = "PK" ] || die "APK файлы бүлінген"
  say "✅ APK дайын: $(basename "$out") ($(awk -v b="$(stat -c %s "$out")" 'BEGIN{printf "%.1f", b/1048576}') МБ)"
  say "📎 ${out}"
}

if [ "$CMD" = last ]; then
  PTR="$(gcloud storage cat "gs://${BUCKET}/halal-apks/latest.txt" 2>/dev/null | head -n 1 || true)"
  [ -n "$PTR" ] || die "Әлі дайын APK жоқ. «🕌 Halal APK» басыңыз."
  deliver "gs://${BUCKET}/${PTR}"; exit 0
fi

git clone -q --depth 1 --branch "$BRANCH" "$REPO_URL" "$WORK/src" || die "Репо алынбады (${BRANCH})"
SHA="$(git -C "$WORK/src" rev-parse --short=7 HEAD)"
VC=$(( $(git -C "$WORK/src" log -1 --format=%ct) - 1700000000 ))
say "▶ Halal Damu APK · коммит ${SHA} · versionCode ${VC}"
OBJ="gs://${BUCKET}/halal-apks/HalalDamu-${SHA}.apk"
if [ "$CMD" != force ] && gcloud storage ls "$OBJ" >/dev/null 2>&1; then
  say "♻️ Бұл коммиттің APK-сы дайын тұр."; deliver "$OBJ"; exit 0
fi
ONGOING="$(gcloud builds list --ongoing --filter="tags=halal-apk" --format='value(id)' 2>/dev/null | head -n 1 || true)"
[ -z "$ONGOING" ] || die "Halal APK қазір жиналып жатыр. Біткен соң «🕌 APK күйі» басыңыз."

# ── Жинау ортасы (Medeo-ның Dockerfile-ы, momyn-t1 ішінде бір рет) ──
HASH="$(cat "$ROOT/ops/apk-builder/Dockerfile" "$ROOT/ops/apk-builder/maven-mirror.init.gradle" | sha256sum | cut -c1-12)"
IMG="${REGION}-docker.pkg.dev/${PROJECT}/halal-apk/builder:${HASH}"
. "$ROOT/ops/lib/ar-image.sh"
IMG_STATE=0; ar_image_state "$IMG" || IMG_STATE=$?
if [ "$IMG_STATE" -eq 0 ]; then
  say "✓ Жинау ортасы дайын, қайта жиналмайды"
elif [ "$IMG_STATE" -eq 2 ]; then
  say "ℹ Жинау ортасын тексеру мүмкін болмады (код ${AR_CODE}): бұрын жиналғаны пайдаланылады"
else
  gcloud artifacts repositories describe halal-apk --location="$REGION" >/dev/null 2>&1 \
    || gcloud artifacts repositories create halal-apk --repository-format=docker --location="$REGION" --quiet >/dev/null 2>"$WORK/err" || need_setup
  say "▶ Жинау ортасы әлі жоқ, дайындалуда (6–12 мин). Бір рет қана: келесі жолы дайыны алынады…"
  gcloud builds submit "$ROOT/ops/apk-builder" --config="$ROOT/ops/apk-builder/cloudbuild.yaml" --substitutions="_IMG=${IMG}" \
    --machine-type=e2-highcpu-8 --quiet --suppress-logs >/dev/null 2>"$WORK/err" || { tail -n 5 "$WORK/err"; die "Жинау ортасы дайындалмады"; }
  ar_image_state "$IMG" || say "⚠️ Жинау ортасы сақталмаған сияқты (код ${AR_CODE}): келесі жолы қайта жиналуы мүмкін"
fi

TAG="${SHA}-$(date +%s)"
cp "$ROOT/ops/halal/build-inside.sh" "$WORK/src/mobile/.build-inside.sh"
{
  cat <<Y
steps:
  - name: '${IMG}'
    entrypoint: 'bash'
    args: ['.build-inside.sh']
    env: ['SHA=${SHA}', 'BUCKET=${BUCKET}', 'BUILD_TAG=${TAG}', 'VERSION_CODE=${VC}', 'EXPECTED_SHA1=${SHA1}']
    secretEnv: ['ANDROID_KEYSTORE_B64', 'ANDROID_KEYSTORE_PASS', 'ANDROID_KEY_ALIAS', 'ANDROID_KEY_PASS', 'GOOGLE_MAPS_ANDROID_KEY']
availableSecrets:
  secretManager:
Y
  for s in ANDROID_KEYSTORE_B64 ANDROID_KEYSTORE_PASS ANDROID_KEY_ALIAS ANDROID_KEY_PASS GOOGLE_MAPS_ANDROID_KEY; do
    printf "    - versionName: 'projects/%s/secrets/%s/versions/latest'\n      env: '%s'\n" "$PROJECT" "$s" "$s"
  done
  cat <<Y
tags: ['halal-apk']
timeout: '2700s'
options:
  logging: CLOUD_LOGGING_ONLY
Y
} > "$WORK/cb.yaml"

BID=""
for MT in e2-highcpu-32 e2-highcpu-8 ""; do
  BID="$(gcloud builds submit "$WORK/src/mobile" --config="$WORK/cb.yaml" --async --format='value(id)' --quiet ${MT:+--machine-type=$MT} 2>"$WORK/err" | tail -n 1 | tr -d '[:space:]' || true)"
  [ -n "$BID" ] && { say "▶ Жинау басталды · машина: ${MT:-әдепкі}"; break; }
done
[ -n "$BID" ] || { tail -n 8 "$WORK/err"; die "Cloud Build іске қосылмады"; }
say "🔗 Cloud Build: https://console.cloud.google.com/cloud-build/builds/${BID}?project=${PROJECT}"

T0=$(date +%s); LAST=""
while true; do
  ST="$(gcloud builds describe "$BID" --format='value(status)' 2>/dev/null || true)"
  STAGE="$(gcloud storage cat "gs://${BUCKET}/halal-cache/status-${TAG}.txt" 2>/dev/null | head -n 1 || true)"
  EL=$(( $(date +%s) - T0 ))
  [ -n "$STAGE" ] && [ "$STAGE" != "$LAST" ] && { say "… $((EL/60)) мин · ${STAGE}"; LAST="$STAGE"; }
  case "$STAGE" in "Дайын"*) deliver "$OBJ"; exit 0 ;; esac
  case "$ST" in
    SUCCESS) deliver "$OBJ"; exit 0 ;;
    FAILURE|TIMEOUT|INTERNAL_ERROR|CANCELLED|EXPIRED)
      say "❌ Жинау сәтсіз (${ST})"
      gcloud storage cat "gs://${BUCKET}/halal-cache/log-${TAG}.txt" 2>/dev/null | tail -n 60 \
        || gcloud builds describe "$BID" --format='value(statusDetail,failureInfo.detail)'
      exit 1 ;;
  esac
  [ "$EL" -lt 2820 ] || { say "⏳ Әлі жиналып жатыр. Кейін «🕌 APK күйі» басыңыз."; exit 0; }
  sleep 10
done
