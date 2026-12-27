# Artifact Registry-де дайын Docker бейнесі бар ма (source арқылы қосылады; тек bash, curl, gcloud керек).
#
# `gcloud artifacts docker images describe` МҰНДА ҚОЛДАНЫЛМАЙДЫ (2026-12-27): ол бейнемен бірге қауіпсіздік сканерінің
# дерегін де сұрайды. Боттың оған рұқсаты болмаса, бейне БАР болса да қате қайтарады, ал скрипт «бейне жоқ» деп
# жинау ортасын әр APK сайын қайта жинап, 6–12 минут жоғалтатын.

# $1 = АЙМАҚ-docker.pkg.dev/ЖОБА/ҚОЙМА/АТЫ:ТЕГІ → 0 бар, 1 жоқ, 2 тексерілмеді (себебі AR_CODE-та)
ar_image_state() {
  local loc="${1%%-docker.pkg.dev/*}" rest="${1#*/}" tag project repo token
  tag="${rest##*:}"; rest="${rest%:*}"
  project="${rest%%/*}"; rest="${rest#*/}"; repo="${rest%%/*}"
  token="$(gcloud auth print-access-token 2>/dev/null || true)"
  # Токен процестер тізімінде көрінбеуі үшін curl-ге stdin арқылы беріледі.
  AR_CODE="$(printf 'header = "Authorization: Bearer %s"\n' "$token" | curl -s -K - -o /dev/null -w '%{http_code}' --retry 2 --max-time 20 \
    "${AR_API:-https://artifactregistry.googleapis.com}/v1/projects/${project}/locations/${loc}/repositories/${repo}/packages/${rest#*/}/tags/${tag}" || true)"
  case "$AR_CODE" in 200) return 0 ;; 404) return 1 ;; *) return 2 ;; esac
}
