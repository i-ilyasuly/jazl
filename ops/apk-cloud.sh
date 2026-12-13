#!/usr/bin/env bash
# Medeo Android APK — Google Cloud Build арқылы жинау (Expo лимитінсіз, кезексіз).
# Telegram терминал-ботынан (📦 APK) немесе Cloud Shell-ден орындалады:
#   bash ops/apk-cloud.sh        — тегін машинада (e2-medium, 120 мин/күн тегін) APK жинап, чатқа жібереді
#   bash ops/apk-cloud.sh fast   — жылдам 8-ядролы машинада (e2-highcpu-8, ~4–5 мин, ~$0.08/APK)
#   bash ops/apk-cloud.sh last   — соңғы дайын APK-ны GCS-тен жүктеп, чатқа жібереді
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PROJECT=$(gcloud config get-value project 2>/dev/null)
[ -n "$PROJECT" ] || { echo "❌ gcloud жобасы таңдалмаған"; exit 1; }
BUCKET="${PROJECT}_cloudbuild"
gcloud storage buckets describe "gs://${BUCKET}" >/dev/null 2>&1 || gcloud storage buckets create "gs://${BUCKET}" --location=europe-west3 --quiet >/dev/null 2>&1 || true

send_from_gcs() {
  local obj="$1"
  local name
  name=$(basename "$obj")
  local out="${TMPDIR:-/tmp}/${name}"
  gcloud storage cp "$obj" "$out" --quiet
  local mb
  mb=$(du -m "$out" | cut -f1)
  echo "✅ APK дайын: ${name} (${mb} МБ)"
  echo "📎 ${out}"
}

if [ "${1:-}" = "last" ]; then
  LAST=$(gcloud storage ls -l "gs://${BUCKET}/medeo-apks/*.apk" 2>/dev/null | grep -v '^TOTAL:' | sort -k2 | tail -n 1 | awk '{print $3}' || true)
  [ -n "$LAST" ] || { echo "ℹ️ Cloud Build-та әлі жиналған APK жоқ. «📦 APK» батырмасын басыңыз."; exit 0; }
  send_from_gcs "$LAST"
  exit 0
fi

SHA=$(git rev-parse --short HEAD)
OBJ="gs://${BUCKET}/medeo-apks/Medeo-${SHA}.apk"
EXTRA=()
if [ "${1:-}" = "fast" ]; then
  EXTRA+=(--machine-type=e2-highcpu-8)
  echo "▶ Google Cloud Build (FAST, 8 vCPU): Medeo APK (коммит ${SHA})"
else
  echo "▶ Google Cloud Build: Medeo APK (коммит ${SHA})"
fi

gcloud beta builds submit mobile \
  --config=ops/cloudbuild-apk.yaml \
  --substitutions="_SHA=${SHA},_BUCKET=${BUCKET}" \
  "${EXTRA[@]}" \
  --quiet

send_from_gcs "$OBJ"
