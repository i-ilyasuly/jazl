#!/usr/bin/env bash
# Medeo Android APK — Google Cloud Build арқылы жылдам, кэшпен, тұрақты қолтаңбамен жинау.
# Telegram терминал-ботынан (📦 APK / 📦 APK күйі) немесе Cloud Shell-ден орындалады:
#   bash ops/apk-cloud.sh                 — ағымдағы коммиттің APK-сын дайындап, чатқа жібереді
#   bash ops/apk-cloud.sh fast            — дәл солай (ескі шақырулармен үйлесімді)
#   bash ops/apk-cloud.sh force           — кэштелген дайын APK болса да, қайта жинайды
#   bash ops/apk-cloud.sh last            — жүріп жатқан жинауды күтіп алады не соңғы дайын APK-ны жібереді
#   bash ops/apk-cloud.sh cancel          — жүріп жатқан APK жинауын тоқтатады
#   bash ops/apk-cloud.sh rebuild-builder — дайын жинау бейнесін (Docker) қайта жинайды
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

CMD="${1:-build}"
FORCE=0
case "$CMD" in
  build|fast) ;;
  force) FORCE=1 ;;
  last|cancel|rebuild-builder) ;;
  *)
    echo "Қолданылуы: bash ops/apk-cloud.sh [build|fast|force|last|cancel|rebuild-builder]"
    exit 2
    ;;
esac

PROJECT="$(gcloud config get-value project 2>/dev/null || true)"
[ -n "$PROJECT" ] || { echo "❌ gcloud жобасы таңдалмаған (gcloud config set project jazl-platform)"; exit 1; }
PROJECT_NUMBER="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)' 2>/dev/null || true)"
REGION="${REGION:-europe-west3}"
BUCKET="${PROJECT}_cloudbuild"

TMP_CFG=""
TMP_BUILD_SH=""
cleanup() {
  rm -f "${TMP_CFG:-}" "${TMP_BUILD_SH:-}"
}
trap cleanup EXIT
trap 'echo; echo "ℹ️ Бақылау тоқтатылды (бұлттағы жинау аяқталса «📦 APK күйі» арқылы аласыз)."; cleanup; exit 143' TERM INT

fmt_dur() {
  local s="$1"
  if [ "$s" -lt 60 ]; then echo "${s} с"; else echo "$((s / 60)) мин $((s % 60)) с"; fi
}

ensure_bucket() {
  gcloud storage buckets describe "gs://${BUCKET}" >/dev/null 2>&1 \
    || gcloud storage buckets create "gs://${BUCKET}" --location="$REGION" --uniform-bucket-level-access --quiet >/dev/null
}

grant_secret_to_cb() {
  local secret="$1"
  [ -n "$PROJECT_NUMBER" ] || return 0
  local policy
  policy="$(gcloud secrets get-iam-policy "$secret" --format=json 2>/dev/null || true)"
  for sa in "${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" "${PROJECT_NUMBER}@cloudbuild.gserviceaccount.com"; do
    if echo "$policy" | grep -q "serviceAccount:${sa}"; then
      continue
    fi
    gcloud secrets add-iam-policy-binding "$secret" \
      --member="serviceAccount:${sa}" \
      --role="roles/secretmanager.secretAccessor" \
      --quiet >/dev/null 2>&1 || true
  done
}

# ── Тұрақты Android қолтаңба кілті (Secret Manager: medeo-android-keystore) ──
# Құпияның өзі ешқашан басылмайды; тек ашық SHA-1 ізі қайтарылады.
KEY_SHA1=""
ensure_keystore() {
  if ! gcloud secrets describe medeo-android-keystore >/dev/null 2>&1; then
    echo "▶ Тұрақты Android қолтаңба кілті жасалуда (тек бір рет)…"
    local json
    json="$(python3 - << 'PYEOF'
import base64, json, os, secrets, subprocess, tempfile

pw = secrets.token_hex(16)
with tempfile.TemporaryDirectory() as d:
    key = os.path.join(d, "k.pem")
    crt = os.path.join(d, "c.pem")
    p12 = os.path.join(d, "ks.p12")
    subprocess.run([
        "openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
        "-keyout", key, "-out", crt, "-days", "10000", "-sha256",
        "-subj", "/CN=Medeo/O=Medeo/C=KZ"
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    subprocess.run([
        "openssl", "pkcs12", "-export", "-in", crt, "-inkey", key,
        "-out", p12, "-name", "medeo", "-passout", f"pass:{pw}"
    ], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    fp = subprocess.check_output(
        ["openssl", "x509", "-in", crt, "-noout", "-fingerprint", "-sha1"],
        text=True
    ).strip().split("=", 1)[1].upper()
    with open(p12, "rb") as f:
        b64 = base64.b64encode(f.read()).decode("ascii")
    print(json.dumps({"sha1": fp, "pass": pw, "p12_b64": b64}), end="")
PYEOF
)"
    printf '%s' "$json" | gcloud secrets create medeo-android-keystore --data-file=- --replication-policy=automatic --quiet >/dev/null
    unset json
  fi
  KEY_SHA1="$(gcloud secrets versions access latest --secret medeo-android-keystore | python3 -c 'import json, sys; print(json.load(sys.stdin)["sha1"].upper())')"
  grant_secret_to_cb "medeo-android-keystore"
  echo "✓ Қолтаңба SHA-1: ${KEY_SHA1}"
}

# ── Google Maps Android кілті (Secret Manager: medeo-google-maps-key) ──
HAS_MAPS=0
ensure_maps_key() {
  local k="" name=""
  if ! gcloud secrets describe medeo-google-maps-key >/dev/null 2>&1; then
    echo "▶ Google Maps Android кілті жасалуда (тек бір рет)…"
    if gcloud services enable maps-android-backend.googleapis.com apikeys.googleapis.com --quiet >/dev/null 2>&1; then
      name="$(gcloud services api-keys create --display-name="medeo-android-maps" \
        --api-target=service=maps-android-backend.googleapis.com \
        --allowed-application="sha1_fingerprint=${KEY_SHA1},package_name=medeo.app" \
        --format='value(response.name)' 2>/dev/null || true)"
      if [ -n "$name" ]; then
        k="$(gcloud services api-keys get-key-string "$name" --format='value(keyString)' 2>/dev/null | tr -d '\n' || true)"
        if [ -n "$k" ]; then
          printf '%s' "$k" | gcloud secrets create medeo-google-maps-key --data-file=- --replication-policy=automatic --quiet >/dev/null || true
          echo "✓ Maps кілті жасалып, medeo.app қолтаңбасына байланды"
        fi
      fi
    fi
    unset k
  fi

  if gcloud secrets describe medeo-google-maps-key >/dev/null 2>&1; then
    HAS_MAPS=1
    grant_secret_to_cb "medeo-google-maps-key"
    k="$(gcloud secrets versions access latest --secret medeo-google-maps-key 2>/dev/null || true)"
    if [ -n "$k" ]; then
      name="$(gcloud services api-keys lookup "$k" --format='value(name)' 2>/dev/null || true)"
      unset k
      if [ -n "$name" ]; then
        local existing
        existing="$(gcloud services api-keys describe "$name" --format=json 2>/dev/null | python3 -c '
import json, sys
j = json.load(sys.stdin)
apps = j.get("restrictions", {}).get("androidKeyRestrictions", {}).get("allowedApplications", [])
for a in apps:
    if a.get("packageName") == "medeo.app" and a.get("sha1Fingerprint"):
        print(a["sha1Fingerprint"].upper())
' 2>/dev/null || true)"
        if [ -n "$existing" ] && ! echo "$existing" | grep -Fxq "$KEY_SHA1"; then
          local args=() seen=" "
          for fp in $KEY_SHA1 $existing; do
            case "$seen" in *" $fp "*) continue ;; esac
            seen="${seen}${fp} "
            args+=(--allowed-application="sha1_fingerprint=${fp},package_name=medeo.app")
          done
          gcloud services api-keys update "$name" "${args[@]}" --api-target=service=maps-android-backend.googleapis.com --quiet >/dev/null 2>&1 \
            && echo "✓ Google Maps кілтіне жаңа қолтаңба SHA-1 қосылды" || true
        fi
      fi
    fi
    unset k
  else
    echo "ℹ️ medeo-google-maps-key жоқ — қосымша картасыз (тізіммен) жиналады"
  fi
}

# ── Дайын жинау Docker бейнесін тексеру / бір рет жинау ──
ensure_builder_image() {
  local force_rebuild="${1:-0}"
  local hash
  hash="$(cat ops/apk-builder/Dockerfile ops/apk-builder/maven-mirror.init.gradle | sha256sum | cut -c1-12)"
  BUILDER_IMG="${REGION}-docker.pkg.dev/${PROJECT}/cloud-run-source-deploy/medeo-apk-builder:${hash}"

  if [ "$force_rebuild" != "1" ] && gcloud artifacts docker images describe "$BUILDER_IMG" >/dev/null 2>&1; then
    echo "✓ Дайын жинау бейнесі бар (${hash})"
    return 0
  fi

  gcloud services enable cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com --quiet >/dev/null 2>&1 || true
  if ! gcloud artifacts repositories describe cloud-run-source-deploy --location="$REGION" >/dev/null 2>&1; then
    gcloud artifacts repositories create cloud-run-source-deploy --repository-format=docker --location="$REGION" --quiet >/dev/null
  fi

  echo "▶ Алғашқы рет жинау ортасы (Docker бейнесі) дайындалуда (~3–4 мин, тек бір рет)…"
  if ! gcloud builds submit ops/apk-builder \
      --config=ops/apk-builder/cloudbuild.yaml \
      --substitutions="_IMG=${BUILDER_IMG}" \
      --machine-type=e2-highcpu-8 \
      --quiet 2>&1 | tail -n 15; then
    gcloud builds submit ops/apk-builder \
      --config=ops/apk-builder/cloudbuild.yaml \
      --substitutions="_IMG=${BUILDER_IMG}" \
      --quiet
  fi
  echo "✓ Жинау бейнесі дайын (${hash})"
}

# ── Жүріп жатқан medeo-apk жинауларын табу (JSON арқылы, фильтр тәуелсіз) ──
# Шығысы: "<id>\t<status>\t<sha>\t<tag>" әр жолға
list_ongoing_apk_builds() {
  gcloud builds list --ongoing --limit=20 --format=json 2>/dev/null | python3 -c '
import json, sys
try:
    builds = json.load(sys.stdin)
except Exception:
    builds = []
for b in builds:
    tags = b.get("tags") or []
    if "medeo-apk" not in tags:
        continue
    bid = b.get("id", "")
    bst = b.get("status", "")
    sha = next((t[10:] for t in tags if t.startswith("medeo-apk-")), "")
    btag = next((t[10:] for t in tags if t.startswith("medeo-tag-")), "")
    print(f"{bid}\t{bst}\t{sha}\t{btag}")
'
}

# ── Дайын APK-ны жүктеп, тексеріп, чатқа жіберу жолын басу ──
deliver_apk() {
  local obj="$1" started_ts="${2:-0}" expected_sha1="${3:-}"
  local name out mb elapsed_str="" actual_sha1=""
  name="$(basename "$obj")"
  out="${TMPDIR:-/tmp}/${name}"
  gcloud storage cp "$obj" "$out" --quiet
  mb="$(du -m "$out" | cut -f1)"
  actual_sha1="$(python3 ops/lib/apk_sha1.py "$out" 2>/dev/null || true)"
  if [ -n "$expected_sha1" ] && [ -n "$actual_sha1" ] && [ "$actual_sha1" != "$expected_sha1" ]; then
    echo "⚠️ Ескерту: бұл APK басқа қолтаңбамен (${actual_sha1}) жиналған"
  fi
  if [ "$started_ts" -gt 0 ]; then
    elapsed_str=" · $(fmt_dur $(($(date +%s) - started_ts)))"
  fi
  echo "✅ APK дайын: ${name} (${mb} МБ${elapsed_str})"
  [ -n "$actual_sha1" ] && echo "🔑 Қолтаңба SHA-1: ${actual_sha1}"
  echo "📎 ${out}"
}

# ── Басталған Cloud Build-ты аяғына дейін бақылау ──
watch_build() {
  local build_id="$1" build_tag="$2" sha="$3" expected_sha1="${4:-}"
  local obj="gs://${BUCKET}/medeo-apks/Medeo-${sha}.apk"
  local link="https://console.cloud.google.com/cloud-build/builds/${build_id}?project=${PROJECT_NUMBER:-$PROJECT}"
  echo "🔗 Cloud Build: ${link}"

  local started last_stage="" last_hb status stage_txt
  started="$(date +%s)"
  last_hb="$started"

  while true; do
    status="$(gcloud builds describe "$build_id" --format='value(status)' 2>/dev/null || echo "")"
    if [ -n "$build_tag" ]; then
      stage_txt="$(gcloud storage cat "gs://${BUCKET}/apk-cache/status-${build_tag}.txt" 2>/dev/null | tr '\n' ' ' | sed 's/  */ /g; s/ *$//' || true)"
    else
      stage_txt=""
    fi

    local now elapsed
    now="$(date +%s)"
    elapsed=$((now - started))

    if [ -n "$stage_txt" ] && [ "$stage_txt" != "$last_stage" ]; then
      echo "… $(fmt_dur "$elapsed") · ${stage_txt}"
      last_stage="$stage_txt"
      last_hb="$now"
    elif [ $((now - last_hb)) -ge 30 ]; then
      echo "… $(fmt_dur "$elapsed") · ${status:-WORKING}${last_stage:+ (${last_stage})}"
      last_hb="$now"
    fi

    case "$status" in
      SUCCESS)
        deliver_apk "$obj" "$started" "$expected_sha1"
        return 0
        ;;
      FAILURE|TIMEOUT|INTERNAL_ERROR|CANCELLED|EXPIRED)
        echo "❌ Жинау сәтсіз аяқталды (${status})."
        if [ -n "$build_tag" ] && gcloud storage ls "gs://${BUCKET}/apk-cache/log-${build_tag}.txt" >/dev/null 2>&1; then
          echo "── Қате логының соңы ──"
          gcloud storage cat "gs://${BUCKET}/apk-cache/log-${build_tag}.txt" 2>/dev/null | tail -n 65 || true
        else
          echo "── Cloud Build логының соңы ──"
          gcloud builds log "$build_id" 2>/dev/null | tail -n 65 || true
        fi
        return 1
        ;;
    esac
    sleep 8
  done
}

# ── Команда: rebuild-builder ──
if [ "$CMD" = "rebuild-builder" ]; then
  ensure_bucket
  ensure_builder_image 1
  exit 0
fi

# ── Команда: cancel ──
if [ "$CMD" = "cancel" ]; then
  ONGOING="$(list_ongoing_apk_builds)"
  if [ -z "$ONGOING" ]; then
    echo "ℹ️ Қазір жүріп жатқан APK жинауы жоқ."
    exit 0
  fi
  while IFS=$'\t' read -r bid bst bsha btag; do
    [ -n "$bid" ] || continue
    echo "⏹ Тоқтатылуда: ${bid} (коммит ${bsha:-?}, ${bst})"
    gcloud builds cancel "$bid" --quiet >/dev/null || true
  done <<< "$ONGOING"
  echo "✅ Белсенді жинаулар тоқтатылды."
  exit 0
fi

# ── Команда: last («📦 APK күйі») ──
if [ "$CMD" = "last" ]; then
  ensure_bucket
  ONGOING="$(list_ongoing_apk_builds | head -n 1 || true)"
  if [ -n "$ONGOING" ]; then
    IFS=$'\t' read -r bid bst bsha btag <<< "$ONGOING"
    echo "⏳ Қазір жиналып жатыр (коммит ${bsha:-?}, күйі: ${bst}) — соны бақылаймын…"
    watch_build "$bid" "$btag" "${bsha:-dev}"
    exit $?
  fi

  SHA="$(git rev-parse --short HEAD 2>/dev/null || true)"
  if [ -n "$SHA" ] && gcloud storage ls "gs://${BUCKET}/medeo-apks/Medeo-${SHA}.apk" >/dev/null 2>&1; then
    deliver_apk "gs://${BUCKET}/medeo-apks/Medeo-${SHA}.apk" 0
    exit 0
  fi

  LAST="$(gcloud storage ls -j "gs://${BUCKET}/medeo-apks/*.apk" 2>/dev/null | python3 -c '
import json, sys
try:
    items = json.load(sys.stdin)
except Exception:
    items = []
objs = [x for x in items if isinstance(x, dict) and x.get("url", "").endswith(".apk")]
objs.sort(key=lambda x: x.get("metadata", {}).get("timeCreated", ""))
print(objs[-1]["url"] if objs else "")
' || true)"
  [ -n "$LAST" ] || { echo "ℹ️ Бұлтта әлі жиналған APK жоқ. «📦 APK» батырмасын басыңыз."; exit 0; }
  deliver_apk "$LAST" 0
  exit 0
fi

# ── Негізгі режим: build / fast / force ──
ensure_bucket
ensure_keystore

SHA="$(git rev-parse --short HEAD)"
OBJ="gs://${BUCKET}/medeo-apks/Medeo-${SHA}.apk"

# 1) Осы коммиттің дәл осы қолтаңбамен дайын APK-сы бұрыннан бар ма?
if [ "$FORCE" -eq 0 ] && gcloud storage ls "$OBJ" >/dev/null 2>&1; then
  TMP_CHECK="${TMPDIR:-/tmp}/Medeo-${SHA}.apk"
  gcloud storage cp "$OBJ" "$TMP_CHECK" --quiet
  GOT_SHA1="$(python3 ops/lib/apk_sha1.py "$TMP_CHECK" 2>/dev/null || true)"
  if [ "$GOT_SHA1" = "$KEY_SHA1" ]; then
    MB="$(du -m "$TMP_CHECK" | cut -f1)"
    echo "♻️ Бұл коммиттің (${SHA}) дайын APK файлы бұлтта бұрыннан бар (${MB} МБ) — қайта жинамай-ақ жіберемін."
    echo "   (Күштеп қайта жинау үшін: bash ops/apk-cloud.sh force)"
    echo "🔑 Қолтаңба SHA-1: ${GOT_SHA1}"
    echo "📎 ${TMP_CHECK}"
    exit 0
  fi
  rm -f "$TMP_CHECK"
  echo "ℹ Бұлттағы ескі APK басқа қолтаңбамен екен — жаңа тұрақты қолтаңбамен қайта жинаймын."
fi

# 2) Осы коммит қазір жиналып жатыр ма (қайта басудан қорғау) немесе ескі коммитті тоқтату
ONGOING="$(list_ongoing_apk_builds)"
SAME_BID=""; SAME_TAG=""
if [ -n "$ONGOING" ]; then
  while IFS=$'\t' read -r bid bst bsha btag; do
    [ -n "$bid" ] || continue
    if [ "$bsha" = "$SHA" ] && [ -z "$SAME_BID" ]; then
      SAME_BID="$bid"
      SAME_TAG="$btag"
    else
      echo "⏹ Ескі коммиттің (${bsha:-?}) аяқталмаған жинауын тоқтату: ${bid}"
      gcloud builds cancel "$bid" --quiet >/dev/null 2>&1 || true
    fi
  done <<< "$ONGOING"
fi

if [ -n "$SAME_BID" ]; then
  echo "♻️ Осы коммиттің (${SHA}) жинауы қазір бұлтта жүріп жатыр — соған жалғанамын!"
  watch_build "$SAME_BID" "$SAME_TAG" "$SHA" "$KEY_SHA1"
  exit $?
fi

# 3) Maps кілті мен дайын Docker жинаушы бейнені тексеру
ensure_maps_key
ensure_builder_image 0

# 4) Артып отыратын versionCode (--depth 50 клонынан тәуелсіз болу үшін коммит уақытынан есептейміз)
COMMIT_TS="$(git log -1 --format=%ct HEAD)"
VC=$((COMMIT_TS - 1700000000))
[ "$VC" -gt 1 ] || VC=1
BUILD_TAG="${SHA}-$(date +%s)"

# 5) Құрастыру скрипті мен уақытша Cloud Build YAML дайындау
TMP_BUILD_SH="${ROOT}/mobile/.medeo-build-inside.sh"
cp "${ROOT}/ops/apk-builder/build-inside.sh" "$TMP_BUILD_SH"
chmod +x "$TMP_BUILD_SH"

TMP_CFG="$(mktemp /tmp/medeo-cb-XXXXXX.yaml)"
{
  cat << EOF
steps:
  - name: '${BUILDER_IMG}'
    entrypoint: 'bash'
    args: ['.medeo-build-inside.sh']
    secretEnv:
      - 'KEYSTORE_JSON'
EOF
  if [ "$HAS_MAPS" -eq 1 ]; then echo "      - 'GOOGLE_MAPS_API_KEY'"; fi
  cat << EOF
    env:
      - 'SHA=${SHA}'
      - 'BUCKET=${BUCKET}'
      - 'BUILD_TAG=${BUILD_TAG}'
      - 'MEDEO_VERSION_CODE=${VC}'
      - 'EAS_BUILD_PROFILE=preview'
      - 'EXPO_PUBLIC_API_URL=https://medeo-api-595435045772.europe-west3.run.app'
      - 'EXPO_PUBLIC_DEMO=1'

availableSecrets:
  secretManager:
    - versionName: 'projects/${PROJECT}/secrets/medeo-android-keystore/versions/latest'
      env: 'KEYSTORE_JSON'
EOF
  if [ "$HAS_MAPS" -eq 1 ]; then
    echo "    - versionName: 'projects/${PROJECT}/secrets/medeo-google-maps-key/versions/latest'"
    echo "      env: 'GOOGLE_MAPS_API_KEY'"
  fi
  cat << EOF

tags:
  - 'medeo-apk'
  - 'medeo-apk-${SHA}'
  - 'medeo-tag-${BUILD_TAG}'

timeout: '2700s'
options:
  logging: CLOUD_LOGGING_ONLY
EOF
} > "$TMP_CFG"

echo "▶ Google Cloud Build басталды: Medeo APK (коммит ${SHA}, versionCode ${VC})"

# 6) Ең қуатты машинадан бастап жіберу (32 vCPU → 8 vCPU → әдепкі)
BUILD_ID=""
SUBMIT_ERR=""
for MT in e2-highcpu-32 e2-highcpu-8 ""; do
  ARGS=(builds submit mobile --config="$TMP_CFG" --async --format='value(id)' --quiet)
  [ -n "$MT" ] && ARGS+=(--machine-type="$MT")
  if OUT_ID="$(gcloud "${ARGS[@]}" 2>"/tmp/cb-submit-err.$$")"; then
    BUILD_ID="$(echo "$OUT_ID" | tr -d '[:space:]')"
    rm -f "/tmp/cb-submit-err.$$"
    echo "✓ Машина: ${MT:-әдепкі} · ID: ${BUILD_ID}"
    break
  else
    SUBMIT_ERR="$(cat "/tmp/cb-submit-err.$$" 2>/dev/null || true)"
    rm -f "/tmp/cb-submit-err.$$"
    echo "ℹ ${MT:-әдепкі} таңдалмады — келесі машина түрін байқаймын…"
  fi
done

rm -f "$TMP_BUILD_SH" "$TMP_CFG"
TMP_BUILD_SH=""; TMP_CFG=""

if [ -z "$BUILD_ID" ]; then
  echo "❌ Cloud Build іске қосылмады:"
  echo "$SUBMIT_ERR"
  exit 1
fi

watch_build "$BUILD_ID" "$BUILD_TAG" "$SHA" "$KEY_SHA1"
