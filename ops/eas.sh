#!/usr/bin/env bash
# Medeo мобильді қосымшасын EAS (Expo) арқылы жинау — Cloud Shell-де (не ноутбукте gcloud бар болса).
# Expo токені тек Secret Manager-де: medeo-expo-token. Экранға шығарылмайды, файлға жазылмайды.
#   bash ops/eas.sh init      — бір рет: Expo-да «medeo» жобасын ашады, projectId-ні app.json-ға жазады (Тұранға жіберіңіз)
#   bash ops/eas.sh android   — Android сынақ нұсқасы (APK, телефонға тікелей орнатылады)
#   bash ops/eas.sh ios       — iOS (TestFlight үшін Apple Developer аккаунты керек)
#   bash ops/eas.sh status    — соңғы жинаулар және жүктеу сілтемелері
#   bash ops/eas.sh maps      — Google Maps кілтін (Secret Manager: medeo-google-maps-key) EAS ортасына жазу (Android картасы)
set -euo pipefail
cd "$(dirname "$0")/../mobile"
EXPO_TOKEN=$(gcloud secrets versions access latest --secret medeo-expo-token 2>/dev/null) || { echo "medeo-expo-token құпиясы табылмады. Алдымен оны Secret Manager-ге қосыңыз."; exit 1; }
export EXPO_TOKEN
# Тәуелділіктер package-lock.json өзгерсе қайта орнатылады (әйтпесе жаңа модуль — мыс. expo-build-properties — табылмай, «expo config» құлайды)
LOCK=$(sha1sum package-lock.json | cut -c1-40)
if [ ! -d node_modules ] || [ "$(cat node_modules/.medeo-lock 2>/dev/null)" != "$LOCK" ]; then
  npm ci --no-audit --no-fund && echo "$LOCK" > node_modules/.medeo-lock
fi
EAS="npx --yes eas-cli@latest"
case "${1:-}" in
  init)
    $EAS whoami
    $EAS init --force
    echo; echo "== Тұранға жіберіңіз (құпия емес) =="
    node -e "const j=require('./app.json').expo; console.log('owner:', j.owner, ' projectId:', j.extra?.eas?.projectId)"
    ;;
  android)
    # Кілт қоймасы Expo-да бар — сұрақсыз. --json: соңында тек сілтеме шығады (Telegram терминалында QR оқылмайды, сондықтан QR сүзіледі)
    OUT=$(mktemp)
    $EAS build --platform android --profile preview --non-interactive --json >"$OUT" 2> >(grep -v '[▄▀█]' >&2)
    node -e '
      const b=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8"))[0]; const j=require("./app.json").expo;
      console.log("\n✅ Жинау дайын");
      if (b.artifacts?.buildUrl) console.log("📦 APK (телефонда ашып орнатыңыз): " + b.artifacts.buildUrl);
      console.log("🔗 Expo беті: https://expo.dev/accounts/" + j.owner + "/projects/" + j.slug + "/builds/" + b.id);
    ' "$OUT"
    rm -f "$OUT" ;;
  ios) $EAS build --platform ios --profile preview ;;
  status) $EAS build:list --limit 5 ;;
  maps)
    # Кілт жоқ болса — Cloud Shell-де өзі жасайды (Patsha, 2026-12-01: «карта тізім ретінде көрінеді»): Maps SDK for Android қосылады,
    # тек осы API-ға шектелген кілт жасалып, Secret Manager-ге (medeo-google-maps-key) салынады. Кілт мәні экранға шықпайды.
    if ! gcloud secrets describe medeo-google-maps-key >/dev/null 2>&1; then
      echo "Кілт жасалуда…"
      gcloud services enable maps-android-backend.googleapis.com apikeys.googleapis.com >/dev/null || exit 1
      KEYNAME=$(gcloud services api-keys create --display-name="medeo-android-maps" --api-target=service=maps-android-backend.googleapis.com --format='value(response.name)' 2>/dev/null) || { echo "Кілт жасалмады"; exit 1; }
      gcloud services api-keys get-key-string "$KEYNAME" --format='value(keyString)' | tr -d '\n' | gcloud secrets create medeo-google-maps-key --data-file=- --replication-policy=automatic >/dev/null && echo "✓ кілт Secret Manager-де"
    fi
    K=$(gcloud secrets versions access latest --secret medeo-google-maps-key 2>/dev/null) || { echo "medeo-google-maps-key құпиясы табылмады."; exit 1; }
    for E in preview production development; do
      $EAS env:create --name GOOGLE_MAPS_API_KEY --value "$K" --environment "$E" --visibility secret --scope project --force --non-interactive >/dev/null && echo "✓ $E"
    done
    unset K ;;
  *) echo "Қолданылуы: bash ops/eas.sh init | android | ios | status | maps"; exit 2 ;;
esac
