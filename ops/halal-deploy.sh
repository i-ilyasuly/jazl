#!/usr/bin/env bash
# Halal Damu сынақ серверінің (halal-mobile-api-test) деплойы — терминал-боттың «🕌 Деплой» батырмасы.
# momyn-t1 жобасындағы halal-mobile-api-test-deploy триггерін іске қосып, аяқталғанын күтеді және /v1/health тексереді.
set -euo pipefail

PROJECT="${HALAL_PROJECT:-momyn-t1}"
TRIGGER="${HALAL_API_TRIGGER:-halal-mobile-api-test-deploy}"
BRANCH="${HALAL_BRANCH:-claude/gracious-lovelace-bvwbi6}"
REPO_URL="${HALAL_REPO:-https://github.com/i-ilyasuly/halaldamubot.git}"
API_URL="${HALAL_API_URL:-https://halal-mobile-api-test-aemuxkh4bq-uc.a.run.app}"

say() { printf '%s\n' "$*"; }
die() { printf '❌ %s\n' "$*"; exit 1; }

say "▶ Halal Damu API деплойы · ${TRIGGER} (${BRANCH})"

BID=""
if OUT=$(gcloud builds triggers run "$TRIGGER" --project="$PROJECT" --branch="$BRANCH" --format="value(metadata.build.id)" --quiet 2>&1); then
  BID=$(printf '%s\n' "$OUT" | grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' | head -n 1 || true)
  if [ -z "$BID" ]; then
    sleep 2
    BID=$(gcloud builds list --project="$PROJECT" --filter="substitutions.TRIGGER_NAME=${TRIGGER}" --limit=1 --format="value(id)" --quiet 2>/dev/null || true)
  fi
  [ -n "$BID" ] || die "Триггер іске қосылды, бірақ Build ID табылмады: ${OUT}"
  say "▶ Cloud Build іске қосылды: ${BID}"
  ST=""
  for _ in $(seq 1 120); do
    ST=$(gcloud builds describe "$BID" --project="$PROJECT" --format="value(status)" --quiet 2>/dev/null || echo "UNKNOWN")
    case "$ST" in
      SUCCESS)
        say "✅ Cloud Build сәтті аяқталды (${BID})"
        break
        ;;
      FAILURE|INTERNAL_ERROR|TIMEOUT|CANCELLED|EXPIRED)
        say "❌ Cloud Build сәтсіз (${ST}): ${BID}"
        gcloud builds log "$BID" --project="$PROJECT" --quiet 2>/dev/null | tail -n 30 || true
        exit 1
        ;;
    esac
    sleep 5
  done
  [ "${ST:-}" = "SUCCESS" ] || die "Күту уақыты бітті (${ST:-UNKNOWN}): ${BID}"
else
  # Егер триггерге тікелей рұқсат жетпесе, дәл сол функцияны gcloud builds submit арқылы жинаймыз
  say "ℹ️ Триггер рұқсаты жетпеді — Cloud Build submit арқылы деплой жасалуда…"
  WORK="$(mktemp -d)"; trap 'rm -rf "$WORK"' EXIT
  git clone -q --depth 1 --branch "$BRANCH" "$REPO_URL" "$WORK/src" || die "Репо жүктелмеді (${BRANCH})"
  SHA="$(git -C "$WORK/src" rev-parse --short=7 HEAD)"
  say "▶ Коммит ${SHA} → halal-mobile-api-test (us-central1)"
  cat > "$WORK/cb.yaml" <<'YAML'
steps:
  - name: gcr.io/google.com/cloudsdktool/cloud-sdk:slim
    entrypoint: gcloud
    args:
      - functions
      - deploy
      - halal-mobile-api-test
      - --gen2
      - --project=momyn-t1
      - --region=us-central1
      - --runtime=python311
      - --source=.
      - --entry-point=mobile_api
      - --trigger-http
      - --quiet
options:
  logging: CLOUD_LOGGING_ONLY
YAML
  gcloud builds submit "$WORK/src" --project="$PROJECT" --config="$WORK/cb.yaml" --quiet --suppress-logs || die "Cloud Build деплойы сәтсіз"
  say "✅ Деплой сәтті аяқталды (${SHA})"
fi

say "▶ Тексеру (${API_URL}/v1/health):"
HEALTH=$(curl -sf "${API_URL}/v1/health" 2>/dev/null || true)
[ -n "$HEALTH" ] || die "Сервис жауап бермеді (${API_URL}/v1/health)"
say "✅ Дайын: ${HEALTH}"
