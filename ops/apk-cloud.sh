#!/usr/bin/env bash
# Medeo Android APK — Google Cloud Build-та жинап, дайын файлды терминал-бот арқылы Telegram-ға жіберу.
# Expo (EAS) лимиті мүлде жұмсалмайды. Скрипт ботпен бірге «git reset --hard origin/main»-нан кейін іске қосылады,
# сондықтан мұндағы өзгеріс ботты қайта орнатпай-ақ келесі басуда күшіне енеді.
#
# ЕРЕЖЕ (2026-12-14, «python3: command not found»): бот контейнерінде тек bash, coreutils, git, curl, jq,
# openssl, node және gcloud бар. Python, Java, unzip, zstd ЖОҚ — бұл скриптте оларды қолданбаңыз.
#
#   bash ops/apk-cloud.sh                 — осы коммиттің APK-сы: бұлтта дайын болса бірден, әйтпесе жинайды
#   bash ops/apk-cloud.sh force           — дайыны болса да қайта жинайды
#   bash ops/apk-cloud.sh last            — жүріп жатқан жинауды күтеді не соңғы дайын APK-ны жібереді
#   bash ops/apk-cloud.sh cancel          — жүріп жатқан APK жинауларын тоқтатады
#   bash ops/apk-cloud.sh doctor          — ештеңе жинамай/өзгертпей, бүкіл тізбекті тексереді
#   bash ops/apk-cloud.sh rebuild-builder — жинау ортасын (Docker бейнесін) қайта жинайды
#
# Бұлттағы орындар (бакет <жоба>_cloudbuild):
#   medeo-apks/<кілт-ізі>/Medeo-<коммит>.apk — дайын APK (тек осы тұрақты кілтпен қол қойылған, жинау ішінде тексерілген)
#   medeo-apks/latest.txt                    — соңғы сәтті APK-ның жолы («📦 APK күйі» үшін)
#   apk-cache/…                              — node_modules / Gradle / C++ кэштері, жинау күйі мен қате логтары
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

CMD="${1:-build}"
FORCE=0
case "$CMD" in
  build|fast) CMD=build ;;
  force) CMD=build; FORCE=1 ;;
  last|cancel|doctor|rebuild-builder) ;;
  *) echo "Қолданылуы: bash ops/apk-cloud.sh [build|force|last|cancel|doctor|rebuild-builder]"; exit 2 ;;
esac

say()  { printf '%s\n' "$*"; }
warn() { printf '⚠️ %s\n' "$*"; }
die()  { printf '❌ %s\n' "$*"; exit 1; }
fmt_dur() { local s="$1"; if [ "$s" -lt 60 ]; then echo "${s} с"; else echo "$((s / 60)) мин $((s % 60)) с"; fi; }

for t in gcloud jq openssl git base64 sha256sum awk stat mktemp; do
  command -v "$t" >/dev/null 2>&1 || die "Бот ортасында «${t}» құралы жоқ"
done

KS_SECRET="medeo-android-keystore"
MAPS_SECRET="medeo-google-maps-key"
REGION="${REGION:-europe-west3}"
AR_REPO="cloud-run-source-deploy"
APK_DIR="medeo-apks"
QUEUE_MAX_S="${APK_QUEUE_MAX_S:-240}"  # қуатты машина 4 минуттан артық кезекте тұрса — кішірек машинамен қайта жібереміз
WATCH_MAX_S="${APK_WATCH_MAX_S:-2820}"  # 47 мин (скрипт басталғаннан): боттың 50 минуттық шегінен бұрын өзіміз әдемі тоқтаймыз
POLL_S="${APK_POLL_S:-8}"
SCRIPT_T0="$(date +%s)"

WORK="$(mktemp -d)"
chmod 700 "$WORK"
INSIDE_COPY=""
cleanup() {
  rm -rf "$WORK"
  [ -n "$INSIDE_COPY" ] && rm -f "$INSIDE_COPY"
  return 0
}
trap cleanup EXIT
trap 'echo; say "ℹ️ Бақылау тоқтатылды. Бұлттағы жинау жалғасады — дайын болғанда «📦 APK күйі» батырмасы файлды әкеледі."; cleanup; exit 143' TERM INT

PROJECT="${PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}"
[ -n "$PROJECT" ] && [ "$PROJECT" != "(unset)" ] || die "gcloud жобасы таңдалмаған (gcloud config set project jazl-platform)"
BUCKET="${PROJECT}_cloudbuild"
PROJECT_NUMBER=""
project_number() {
  [ -n "$PROJECT_NUMBER" ] || PROJECT_NUMBER="$(gcloud projects describe "$PROJECT" --format='value(projectNumber)' 2>/dev/null || true)"
  printf '%s' "$PROJECT_NUMBER"
}

# ── Бакет ──
ensure_bucket() {
  gcloud storage buckets describe "gs://${BUCKET}" >/dev/null 2>&1 && return 0
  say "▶ Бұлттағы сақтау орны (gs://${BUCKET}) ашылуда…"
  # gcloud builds submit-тің өзі де осы атпен US аймағында ашады — жинау машиналары сонда
  gcloud storage buckets create "gs://${BUCKET}" --location=US --uniform-bucket-level-access --quiet >/dev/null 2>"$WORK/err" \
    || gcloud storage buckets describe "gs://${BUCKET}" >/dev/null 2>&1 \
    || { tail -n 3 "$WORK/err"; die "gs://${BUCKET} ашылмады"; }
}

# ── Тұрақты Android қолтаңба кілті (Secret Manager: medeo-android-keystore) ──
# Пішімі: {"sha1":"AA:BB:…","pass":"…","p12_b64":"…"}. Құпияның өзі ешқашан экранға/логқа шықпайды.
# Кілт тек бір рет жасалады: құпияда жұмыс істейтін нұсқа бар болса — жаңасы ЕШҚАШАН жасалмайды
# (әйтпесе телефондағы Medeo үстінен орнатылмай қалады).
KEY_SHA1=""
KEY_ID=""
mint_keystore() {
  local d="$WORK/ks" pw fp
  mkdir -m 700 "$d"
  pw="$(openssl rand -hex 16)"
  openssl req -x509 -newkey rsa:2048 -nodes -keyout "$d/k.pem" -out "$d/c.pem" -days 10000 -sha256 \
    -subj "/CN=Medeo/O=Medeo/C=KZ" >/dev/null 2>&1 || die "openssl кілт жасай алмады"
  MEDEO_KS_PW="$pw" openssl pkcs12 -export -in "$d/c.pem" -inkey "$d/k.pem" -out "$d/ks.p12" -name medeo \
    -keypbe AES-256-CBC -certpbe AES-256-CBC -macalg SHA256 -passout env:MEDEO_KS_PW >/dev/null 2>&1 \
    || die "openssl PKCS12 файлын жасай алмады"
  fp="$(openssl x509 -in "$d/c.pem" -noout -fingerprint -sha1 | cut -d= -f2 | tr 'a-f' 'A-F')"
  base64 -w0 "$d/ks.p12" > "$d/b64"
  jq -cn --arg sha1 "$fp" --arg pass "$pw" --rawfile b64 "$d/b64" '{sha1: $sha1, pass: $pass, p12_b64: $b64}' > "$d/ks.json"
  gcloud secrets versions add "$KS_SECRET" --data-file="$d/ks.json" --quiet >/dev/null 2>"$WORK/err" \
    || { tail -n 3 "$WORK/err"; rm -rf "$d"; die "Кілт Secret Manager-ге жазылмады"; }
  rm -rf "$d"
  unset pw
}

load_keystore() {  # $1=1 болса — жоқ болғанда жасайды; 0 болса — тек оқиды
  local may_create="${1:-1}" json=""
  if ! json="$(gcloud secrets versions access latest --secret "$KS_SECRET" 2>"$WORK/err")"; then
    json=""
    if ! gcloud secrets describe "$KS_SECRET" >/dev/null 2>&1; then
      [ "$may_create" = 1 ] || return 1
      say "▶ Тұрақты Android қолтаңба кілті жасалуда (тек бір рет)…"
      gcloud services enable secretmanager.googleapis.com --quiet >/dev/null 2>&1 || true
      gcloud secrets create "$KS_SECRET" --replication-policy=automatic --quiet >/dev/null 2>"$WORK/err" \
        || { tail -n 3 "$WORK/err"; die "Secret Manager-де ${KS_SECRET} құпиясы ашылмады"; }
      mint_keystore
    else
      local versions
      versions="$(gcloud secrets versions list "$KS_SECRET" --filter='state=ENABLED' --format='value(name)' 2>"$WORK/err")" \
        || { tail -n 3 "$WORK/err"; die "${KS_SECRET} құпиясының нұсқалары оқылмады — кілтті қайта жасамаймын."; }
      if [ -z "$versions" ]; then
        [ "$may_create" = 1 ] || return 1
        say "▶ ${KS_SECRET} құпиясы бос екен — тұрақты кілт жасалуда (тек бір рет)…"
        mint_keystore
      else
        tail -n 3 "$WORK/err"
        die "${KS_SECRET} кілті бар, бірақ оқылмады — жаңасын жасамаймын (қолтаңба ауыспасын)."
      fi
    fi
    json="$(gcloud secrets versions access latest --secret "$KS_SECRET" 2>"$WORK/err")" \
      || { tail -n 3 "$WORK/err"; die "Жаңа кілт оқылмады"; }
  fi
  if ! printf '%s' "$json" | jq -e '(.sha1|type=="string") and (.pass|type=="string") and (.p12_b64|type=="string") and (.p12_b64|length > 500)' >/dev/null 2>&1; then
    unset json
    die "${KS_SECRET} құпиясының пішімі дұрыс емес (sha1/pass/p12_b64 керек) — қолмен тексеріңіз, кілтті ауыстырмаймын."
  fi
  KEY_SHA1="$(printf '%s' "$json" | jq -r '.sha1' | tr 'a-f' 'A-F')"
  unset json
  [[ "$KEY_SHA1" =~ ^([0-9A-F]{2}:){19}[0-9A-F]{2}$ ]] || die "Кілттің SHA-1 ізі дұрыс емес"
  KEY_ID="$(printf '%s' "$KEY_SHA1" | tr -d ':' | cut -c1-10)"
}

apk_obj() { printf '%s/%s/Medeo-%s.apk' "$APK_DIR" "$1" "$2"; }   # $1=KEY_ID $2=SHA

# ── Cloud Build қызмет аккаунтының құқықтары (құпияны оқу + бакетке жазу) ──
CB_SAS=()
detect_cb_sas() {
  local sa num
  sa="$(gcloud builds get-default-service-account --format='value(serviceAccountEmail)' 2>/dev/null || true)"
  sa="${sa##*/}"
  if [[ "$sa" == *@* ]]; then
    CB_SAS=("$sa")
  else
    num="$(project_number)"
    [ -n "$num" ] && CB_SAS=("${num}-compute@developer.gserviceaccount.com" "${num}@cloudbuild.gserviceaccount.com")
  fi
}

PROJ_POLICY=""
load_project_policy() {
  [ -n "$PROJ_POLICY" ] && return 0
  PROJ_POLICY="$WORK/project-policy.json"
  gcloud projects get-iam-policy "$PROJECT" --format=json > "$PROJ_POLICY" 2>/dev/null || echo '{}' > "$PROJ_POLICY"
}
# Жоба деңгейінде аккаунтта берілген рөлдердің бірі бар ма?
has_project_role() {  # $1=SA, қалғаны — рөлдер
  local sa="$1"; shift
  load_project_policy
  local roles; roles="$(jq -r --arg m "serviceAccount:${sa}" '.bindings[]? | select((.members // []) | index($m)) | .role' "$PROJ_POLICY")"
  local r; for r in "$@"; do printf '%s\n' "$roles" | grep -Fxq "$r" && return 0; done
  return 1
}
policy_has() {  # $1=policy json файлы, $2=рөл, $3=SA
  jq -e --arg r "$2" --arg m "serviceAccount:$3" '[.bindings[]? | select(.role == $r) | (.members // [])[]] | index($m) != null' "$1" >/dev/null 2>&1
}

grant_secret_access() {  # $1=құпия
  local secret="$1" sa primary="${CB_SAS[0]:-}"
  gcloud secrets get-iam-policy "$secret" --format=json > "$WORK/sp.json" 2>/dev/null || echo '{}' > "$WORK/sp.json"
  for sa in "${CB_SAS[@]}"; do
    has_project_role "$sa" roles/owner roles/secretmanager.admin roles/secretmanager.secretAccessor && continue
    policy_has "$WORK/sp.json" roles/secretmanager.secretAccessor "$sa" && continue
    if gcloud secrets add-iam-policy-binding "$secret" --member="serviceAccount:${sa}" \
         --role=roles/secretmanager.secretAccessor --quiet >/dev/null 2>"$WORK/err"; then
      say "✓ Жинау аккаунтына (${sa%%@*}) ${secret} құпиясын оқу рұқсаты берілді"
    elif [ "$sa" = "$primary" ]; then
      warn "${sa} аккаунтына ${secret} құпиясын оқу рұқсаты берілмеді: $(tail -n 1 "$WORK/err")"
    fi
  done
}

grant_bucket_access() {
  local sa primary="${CB_SAS[0]:-}"
  gcloud storage buckets get-iam-policy "gs://${BUCKET}" --format=json > "$WORK/bp.json" 2>/dev/null || echo '{}' > "$WORK/bp.json"
  for sa in "${CB_SAS[@]}"; do
    has_project_role "$sa" roles/owner roles/editor roles/storage.admin roles/storage.objectAdmin && continue
    policy_has "$WORK/bp.json" roles/storage.objectAdmin "$sa" && continue
    policy_has "$WORK/bp.json" roles/storage.admin "$sa" && continue
    if gcloud storage buckets add-iam-policy-binding "gs://${BUCKET}" --member="serviceAccount:${sa}" \
         --role=roles/storage.objectAdmin --quiet >/dev/null 2>"$WORK/err"; then
      say "✓ Жинау аккаунтына (${sa%%@*}) кэш/APK сақтау орнына жазу рұқсаты берілді"
    elif [ "$sa" = "$primary" ]; then
      warn "${sa} аккаунтына gs://${BUCKET} жазу рұқсаты берілмеді: $(tail -n 1 "$WORK/err")"
    fi
  done
}

# ── Google Maps кілті (Secret Manager: medeo-google-maps-key) ──
# Кілт бұрыннан бар (ops/eas.sh maps). Жаңа кілт ЖАСАМАЙМЫЗ; тек шектеуі болса, оған жаңа қолтаңбаны қосамыз.
HAS_MAPS=0
ensure_maps_key() {
  local k="" name="" existing ours args=() seen=" " fp
  if ! k="$(gcloud secrets versions access latest --secret "$MAPS_SECRET" 2>/dev/null)" || [ -z "$k" ]; then
    warn "Google Maps кілті (${MAPS_SECRET}) табылмады — қосымшада карта орнына тізім көрінеді."
    return 0
  fi
  HAS_MAPS=1
  grant_secret_access "$MAPS_SECRET"
  name="$(gcloud services api-keys lookup "$k" --format='value(name)' 2>/dev/null || true)"
  unset k
  if [ -z "$name" ]; then
    warn "Maps кілтінің шектеуі тексерілмеді (кілт бұл жобада табылмады) — карта бос көрінсе, Тұранға айтыңыз."
    return 0
  fi
  existing="$(gcloud services api-keys describe "$name" --format=json 2>/dev/null \
    | jq -r '.restrictions.androidKeyRestrictions.allowedApplications[]? | select(.packageName == "medeo.app") | .sha1Fingerprint // empty' \
    | tr 'a-f' 'A-F' | tr -d ':' || true)"
  # Шектеу мүлде жоқ болса — кілт кез келген қолтаңбамен жұмыс істейді, тиіспейміз
  [ -n "$existing" ] || return 0
  ours="$(printf '%s' "$KEY_SHA1" | tr -d ':')"
  printf '%s\n' "$existing" | grep -Fxq "$ours" && return 0
  for fp in $ours $existing; do
    case "$seen" in *" $fp "*) continue ;; esac
    seen="${seen}${fp} "
    args+=(--allowed-application="sha1_fingerprint=$(printf '%s' "$fp" | sed -E 's/(..)/\1:/g; s/:$//'),package_name=medeo.app")
  done
  if gcloud services api-keys update "$name" "${args[@]}" --api-target=service=maps-android-backend.googleapis.com --quiet >/dev/null 2>"$WORK/err"; then
    say "✓ Google Maps кілтіне жаңа қолтаңба қосылды (карта осы APK-да да ашылады)"
  else
    warn "Maps кілтіне жаңа қолтаңба қосылмады — APK-да карта бос болуы мүмкін: $(tail -n 1 "$WORK/err")"
  fi
}

# ── Жинау ортасы: дайын Docker бейнесі (Android SDK, NDK, JDK 17, Node 22, Gradle) ──
. "$ROOT/ops/lib/ar-image.sh"
BUILDER_IMG=""
builder_img_name() {
  local hash
  hash="$(cat ops/apk-builder/Dockerfile ops/apk-builder/maven-mirror.init.gradle | sha256sum | cut -c1-12)"
  BUILDER_IMG="${REGION}-docker.pkg.dev/${PROJECT}/${AR_REPO}/medeo-apk-builder:${hash}"
}
ensure_builder_image() {
  local force_rebuild="${1:-0}" bid="" mt rc state=0
  builder_img_name
  if [ "$force_rebuild" != 1 ]; then
    ar_image_state "$BUILDER_IMG" || state=$?
    case "$state" in
      0) say "✓ Жинау ортасы дайын (${BUILDER_IMG##*:})"; return 0 ;;
      2) say "ℹ Жинау ортасын тексеру мүмкін болмады (код ${AR_CODE}): бұрын жиналғаны пайдаланылады"; return 0 ;;
    esac
  fi
  gcloud services enable cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com --quiet >/dev/null 2>&1 \
    || warn "Cloud Build / Artifact Registry API-ларын қосу тексерілмеді"
  if ! gcloud artifacts repositories describe "$AR_REPO" --location="$REGION" >/dev/null 2>&1; then
    gcloud artifacts repositories create "$AR_REPO" --repository-format=docker --location="$REGION" --quiet >/dev/null 2>"$WORK/err" \
      || { tail -n 3 "$WORK/err"; die "Artifact Registry қоймасы ашылмады"; }
  fi
  say "▶ Жинау ортасы (Docker бейнесі) дайындалуда — алғашқы рет қана, шамамен 6–12 мин…"
  for mt in e2-highcpu-8 ""; do
    if bid="$(gcloud builds submit ops/apk-builder --config=ops/apk-builder/cloudbuild.yaml \
          --substitutions="_IMG=${BUILDER_IMG}" --async --format='value(id)' --quiet ${mt:+--machine-type=$mt} 2>"$WORK/err" | tail -n 1 | tr -d '[:space:]')" \
        && [ -n "$bid" ]; then
      break
    fi
    bid=""
    say "ℹ ${mt:-әдепкі} машина таңдалмады: $(grep -v '^$' "$WORK/err" | tail -n 1)"
  done
  [ -n "$bid" ] || { tail -n 5 "$WORK/err"; die "Жинау ортасын дайындау іске қосылмады"; }
  rc=0
  watch_build image "$bid" "" "" "" || rc=$?
  [ "$rc" -eq 0 ] || die "Жинау ортасы дайындалмады (жоғарыдағы логты қараңыз)"
  say "✓ Жинау ортасы дайын (${BUILDER_IMG##*:})"
}

# ── Жүріп жатқан medeo-apk жинаулары: "<id>\t<status>\t<sha>\t<tag>\t<key>" ──
list_ongoing_apk_builds() {
  gcloud builds list --ongoing --limit=50 --format=json 2>/dev/null | jq -r '
    def t($p): ((.tags // []) | map(select(startswith($p))) | (.[0] // "") | ltrimstr($p));
    .[]? | select((.tags // []) | index("medeo-apk")) | [.id, .status, t("medeo-apk-"), t("medeo-tag-"), t("medeo-key-")] | @tsv' 2>/dev/null || true
}

# ── Дайын APK-ны бұлттан алып, ботқа «📎 жол» деп беру (бот файлдың өзін чатқа жібереді) ──
deliver_apk() {  # $1=gs://… $2=басталған уақыт (0 — жоқ)
  local obj="$1" started="${2:-0}" name out size mb extra=""
  name="$(basename "$obj")"
  out="${TMPDIR:-/tmp}/${name}"
  rm -f "$out"
  gcloud storage cp "$obj" "$out" --quiet >/dev/null 2>"$WORK/err" \
    || { tail -n 3 "$WORK/err"; die "APK бұлттан жүктелмеді (${obj})"; }
  size="$(stat -c %s "$out" 2>/dev/null || echo 0)"
  if [ "$size" -lt 1000000 ] || [ "$(head -c 2 "$out")" != "PK" ]; then
    rm -f "$out"
    die "Бұлттағы APK бүлінген сияқты (${size} байт). «bash ops/apk-cloud.sh force» арқылы қайта жинаңыз."
  fi
  mb="$(awk -v b="$size" 'BEGIN { printf "%.1f", b / 1048576 }')"
  [ "$started" -gt 0 ] && extra=" · $(fmt_dur $(($(date +%s) - started)))"
  say "✅ APK дайын: ${name} (${mb} МБ${extra})"
  say "📎 ${out}"
}

# ── Жинау сәтсіз болса: себебін және логтың соңын көрсету ──
show_failure() {  # $1=build id, $2=build tag ("" — бейне жинауы)
  local bid="$1" tag="$2" detail
  detail="$(gcloud builds describe "$bid" --format='value(statusDetail,failureInfo.detail)' 2>/dev/null | tr '\t' ' ' | sed 's/  */ /g; s/^ //; s/ $//' || true)"
  [ -n "$detail" ] && say "Себебі: ${detail}"
  if [ -n "$tag" ] && gcloud storage cat "gs://${BUCKET}/apk-cache/log-${tag}.txt" > "$WORK/log" 2>/dev/null && [ -s "$WORK/log" ]; then
    say "── Жинау логының соңы ──"
    tail -n 60 "$WORK/log"
  else
    say "── Cloud Build логының соңы ──"
    gcloud logging read "resource.type=\"build\" AND resource.labels.build_id=\"${bid}\"" \
      --limit=60 --order=desc --freshness=1d --format='value(textPayload)' 2>/dev/null | tac || true
  fi
  case "$detail" in
    *ecret*|*SECRET*) say "💡 Жинау құпияны оқи алмады. «bash ops/apk-cloud.sh doctor» құқықтарды көрсетеді; қайта «📦 APK» басқанда рұқсат қайта беріледі." ;;
    *ermission*|*PERMISSION*|*403*) say "💡 Құқық жетпеді. «bash ops/apk-cloud.sh doctor» нақты не жетпейтінін көрсетеді." ;;
    *uota*|*QUOTA*) say "💡 Бұлт квотасы жетпеді — бірнеше минуттан кейін қайта басып көріңіз." ;;
  esac
  say "🔗 Толық лог: https://console.cloud.google.com/cloud-build/builds/${bid}?project=${PROJECT}"
}

# ── Жинауды бақылау ──
# Қайтарады: 0 — дайын (APK жеткізілді), 1 — сәтсіз, 3 — машина кезекте тым ұзақ тұрды, 4 — бақылау уақыты бітті
watch_build() {  # $1=apk|image $2=id $3=tag $4=sha $5=key_id [$6=1 — кезектен құтқаруға болады]
  local kind="$1" bid="$2" tag="$3" sha="$4" kid="$5" can_requeue="${6:-0}"
  local started now elapsed status stage="" last_stage="" last_hb queued_since=0
  started="$(date +%s)"; last_hb="$started"
  while true; do
    status="$(gcloud builds describe "$bid" --format='value(status)' 2>/dev/null || true)"
    if [ "$kind" = apk ] && [ -n "$tag" ]; then
      stage="$(gcloud storage cat "gs://${BUCKET}/apk-cache/status-${tag}.txt" 2>/dev/null | head -n 1 || true)"
    fi
    now="$(date +%s)"; elapsed=$((now - started))

    if [ -n "$stage" ] && [ "$stage" != "$last_stage" ]; then
      say "… $(fmt_dur "$elapsed") · ${stage}"
      last_stage="$stage"; last_hb="$now"
    elif [ $((now - last_hb)) -ge 45 ]; then
      case "$status" in
        QUEUED|PENDING) say "… $(fmt_dur "$elapsed") · бұлттағы машина кезекте" ;;
        *) say "… $(fmt_dur "$elapsed") · ${status:-WORKING}${last_stage:+ · ${last_stage}}" ;;
      esac
      last_hb="$now"
    fi

    # APK бұлтқа сақталды ([5/5] — тек кэш сақталып жатыр) — күтпей-ақ жібереміз
    if [ "$kind" = apk ]; then
      case "$stage" in
        "[5/5]"*|"Дайын"*)
          [ "$status" = SUCCESS ] || say "ℹ APK дайын; бұлтта енді келесі жинауларды жылдамдататын кэш сақталып жатыр — оны күтпейміз."
          deliver_apk "gs://${BUCKET}/$(apk_obj "$kid" "$sha")" "$started"
          return 0 ;;
      esac
    fi

    case "$status" in
      SUCCESS)
        if [ "$kind" = apk ]; then
          deliver_apk "gs://${BUCKET}/$(apk_obj "$kid" "$sha")" "$started"
        fi
        return 0 ;;
      FAILURE|TIMEOUT|INTERNAL_ERROR|CANCELLED|EXPIRED)
        say "❌ Жинау сәтсіз аяқталды (${status}, $(fmt_dur "$elapsed"))."
        show_failure "$bid" "$tag"
        return 1 ;;
      QUEUED|PENDING)
        [ "$queued_since" -gt 0 ] || queued_since="$now"
        if [ "$can_requeue" = 1 ] && [ $((now - queued_since)) -ge "$QUEUE_MAX_S" ]; then
          return 3
        fi ;;
      *) queued_since=0 ;;
    esac

    if [ $((now - SCRIPT_T0)) -ge "$WATCH_MAX_S" ]; then
      say "⏳ Жинау әлі жүріп жатыр ($(fmt_dur "$elapsed")). Дайын болғанда «📦 APK күйі» батырмасы файлды әкеледі."
      return 4
    fi
    sleep "$POLL_S"
  done
}

# ═════════════════════════════ Командалар ═════════════════════════════

# ── doctor: ештеңе өзгертпей тексеру ──
if [ "$CMD" = doctor ]; then
  ok()  { say "✓ $*"; }
  bad() { say "✗ $*"; }
  say "Жоба: ${PROJECT} (№ $(project_number || true))"
  gcloud storage buckets describe "gs://${BUCKET}" >/dev/null 2>&1 && ok "Сақтау орны gs://${BUCKET}" || bad "gs://${BUCKET} жоқ (бірінші «📦 APK» өзі ашады)"
  if load_keystore 0; then ok "Қолтаңба кілті: SHA-1 ${KEY_SHA1}"; else bad "Қолтаңба кілті әлі жоқ (бірінші «📦 APK» өзі жасайды)"; fi
  detect_cb_sas
  [ "${#CB_SAS[@]}" -gt 0 ] && ok "Cloud Build аккаунты: ${CB_SAS[*]}" || bad "Cloud Build аккаунты анықталмады"
  for sa in "${CB_SAS[@]}"; do
    load_project_policy
    roles="$(jq -r --arg m "serviceAccount:${sa}" '[.bindings[]? | select((.members // []) | index($m)) | .role] | join(", ")' "$PROJ_POLICY")"
    say "  ${sa}: ${roles:-жоба деңгейінде рөл жоқ}"
    for s in "$KS_SECRET" "$MAPS_SECRET"; do
      gcloud secrets describe "$s" >/dev/null 2>&1 || continue
      gcloud secrets get-iam-policy "$s" --format=json > "$WORK/sp.json" 2>/dev/null || echo '{}' > "$WORK/sp.json"
      if has_project_role "$sa" roles/owner roles/secretmanager.admin roles/secretmanager.secretAccessor || policy_has "$WORK/sp.json" roles/secretmanager.secretAccessor "$sa"; then
        ok "  ${s} оқи алады"; else bad "  ${s} оқи алмайды (келесі «📦 APK» рұқсат береді)"; fi
    done
  done
  if gcloud secrets versions access latest --secret "$MAPS_SECRET" >/dev/null 2>&1; then ok "Google Maps кілті бар"; else bad "Google Maps кілті жоқ — картасыз жиналады"; fi
  builder_img_name
  if ar_image_state "$BUILDER_IMG"; then ok "Жинау ортасы дайын (${BUILDER_IMG##*:})"; elif [ "$AR_CODE" = 404 ]; then bad "Жинау ортасы әлі жоқ (бірінші жинауда ~6–12 мин дайындалады)"; else bad "Жинау ортасы тексерілмеді (код ${AR_CODE})"; fi
  say "Соңғы APK жинаулары:"
  gcloud builds list --limit=30 --format=json 2>/dev/null \
    | jq -r '[.[]? | select((.tags // []) | index("medeo-apk"))][:5][] | "  \(.createTime[0:16]) · \(.status) · \(.id)"' 2>/dev/null || true
  ptr="$(gcloud storage cat "gs://${BUCKET}/${APK_DIR}/latest.txt" 2>/dev/null | head -n 1 || true)"
  [ -n "$ptr" ] && ok "Соңғы дайын APK: ${ptr}" || say "ℹ Бұлтта әлі дайын APK жоқ"
  exit 0
fi

# ── rebuild-builder ──
if [ "$CMD" = rebuild-builder ]; then
  ensure_bucket
  ensure_builder_image 1
  exit 0
fi

# ── cancel ──
if [ "$CMD" = cancel ]; then
  ONGOING="$(list_ongoing_apk_builds)"
  [ -n "$ONGOING" ] || { say "ℹ️ Қазір жүріп жатқан APK жинауы жоқ."; exit 0; }
  while IFS=$'\t' read -r bid bst bsha btag bkey; do
    [ -n "$bid" ] || continue
    say "⏹ Тоқтатылуда: коммит ${bsha:-?} (${bst})"
    gcloud builds cancel "$bid" --quiet >/dev/null 2>&1 || warn "${bid} тоқтатылмады"
  done <<< "$ONGOING"
  say "✅ Белсенді APK жинаулары тоқтатылды."
  exit 0
fi

# ── last («📦 APK күйі») ──
if [ "$CMD" = last ]; then
  ONGOING="$(list_ongoing_apk_builds | head -n 1)"
  if [ -n "$ONGOING" ]; then
    IFS=$'\t' read -r bid bst bsha btag bkey <<< "$ONGOING"
    say "⏳ Қазір бұлтта жиналып жатыр (коммит ${bsha:-?}) — дайын болғанша күтемін…"
    rc=0; watch_build apk "$bid" "$btag" "$bsha" "$bkey" || rc=$?
    [ "$rc" -eq 4 ] && exit 0
    exit "$rc"
  fi
  PTR="$(gcloud storage cat "gs://${BUCKET}/${APK_DIR}/latest.txt" 2>/dev/null | head -n 1 | tr -d '[:space:]' || true)"
  if [[ "$PTR" =~ ^${APK_DIR}/[0-9A-F]+/Medeo-[0-9a-f]+\.apk$ ]]; then
    deliver_apk "gs://${BUCKET}/${PTR}" 0
    exit 0
  fi
  say "ℹ️ Бұлтта әлі дайын APK жоқ. «📦 APK» батырмасын басыңыз."
  exit 0
fi

# ═════════════════════ Негізгі режим: build / force ═════════════════════
T0="$(date +%s)"
SHA="$(git rev-parse --short=7 HEAD)"
say "▶ Medeo APK · коммит ${SHA}"
ensure_bucket
load_keystore 1
OBJ="gs://${BUCKET}/$(apk_obj "$KEY_ID" "$SHA")"

# 1) Осы коммиттің APK-сы бұлтта бұрыннан бар ма? (тек осы тұрақты кілттің қалтасында іздейміз)
if [ "$FORCE" -eq 0 ] && gcloud storage ls "$OBJ" >/dev/null 2>&1; then
  say "♻️ Бұл коммиттің APK-сы бұлтта дайын тұр — қайта жинамай-ақ жіберемін. (Қайта жинау: bash ops/apk-cloud.sh force)"
  deliver_apk "$OBJ" "$T0"
  exit 0
fi

# 2) Осы коммит қазір жиналып жатса — соған жалғанамыз; ескі коммиттердің жинауын тоқтатамыз
SAME=""
while IFS=$'\t' read -r bid bst bsha btag bkey; do
  [ -n "$bid" ] || continue
  if [ "$bsha" = "$SHA" ] && [ "$bkey" = "$KEY_ID" ] && [ -z "$SAME" ] && [ "$FORCE" -eq 0 ]; then
    SAME="${bid}"$'\t'"${btag}"
  else
    # APK-сы дайын, тек келесі жинауды жылдамдататын кэшті сақтап жатқан жинауды тоқтатпаймыз
    bstage="$(gcloud storage cat "gs://${BUCKET}/apk-cache/status-${btag}.txt" 2>/dev/null | head -n 1 || true)"
    case "$bstage" in
      "[5/5]"*|"Дайын"*) say "ℹ Алдыңғы жинау (коммит ${bsha:-?}) кэшін сақтап жатыр — оған тиіспеймін." ;;
      *) say "⏹ Ескі жинау тоқтатылды (коммит ${bsha:-?})"
         gcloud builds cancel "$bid" --quiet >/dev/null 2>&1 || true ;;
    esac
  fi
done <<< "$(list_ongoing_apk_builds)"
if [ -n "$SAME" ]; then
  IFS=$'\t' read -r bid btag <<< "$SAME"
  say "♻️ Бұл коммит бұлтта қазір жиналып жатыр — соған жалғандым."
  rc=0; watch_build apk "$bid" "$btag" "$SHA" "$KEY_ID" || rc=$?
  [ "$rc" -eq 4 ] && exit 0
  exit "$rc"
fi

# 3) Құқықтар, Maps кілті, жинау ортасы
detect_cb_sas
grant_secret_access "$KS_SECRET"
grant_bucket_access
ensure_maps_key
ensure_builder_image 0

# 4) Жинау баптауы
COMMIT_TS="$(git log -1 --format=%ct HEAD)"
VC=$((COMMIT_TS - 1700000000)); [ "$VC" -gt 1 ] || VC=1   # әр жаңа коммитте өседі → үстінен орнатылады
BUILD_TAG="${SHA}-$(date +%s)"

INSIDE_COPY="${ROOT}/mobile/.medeo-build-inside.sh"
cp "${ROOT}/ops/apk-builder/build-inside.sh" "$INSIDE_COPY"
chmod +x "$INSIDE_COPY"

CFG="$WORK/cloudbuild-apk.yaml"
{
  cat << EOF
steps:
  - name: '${BUILDER_IMG}'
    entrypoint: 'bash'
    args: ['.medeo-build-inside.sh']
    secretEnv: ['KEYSTORE_JSON'$( [ "$HAS_MAPS" -eq 1 ] && printf ", 'GOOGLE_MAPS_API_KEY'" )]
    env:
      - 'SHA=${SHA}'
      - 'BUCKET=${BUCKET}'
      - 'BUILD_TAG=${BUILD_TAG}'
      - 'APK_OBJ=$(apk_obj "$KEY_ID" "$SHA")'
      - 'APK_LATEST=${APK_DIR}/latest.txt'
      - 'MEDEO_VERSION_CODE=${VC}'
      - 'EAS_BUILD_PROFILE=preview'
      - 'EXPO_PUBLIC_API_URL=https://medeo-api-595435045772.europe-west3.run.app'
      - 'EXPO_PUBLIC_DEMO=1'
availableSecrets:
  secretManager:
    - versionName: 'projects/${PROJECT}/secrets/${KS_SECRET}/versions/latest'
      env: 'KEYSTORE_JSON'
EOF
  if [ "$HAS_MAPS" -eq 1 ]; then
    cat << EOF
    - versionName: 'projects/${PROJECT}/secrets/${MAPS_SECRET}/versions/latest'
      env: 'GOOGLE_MAPS_API_KEY'
EOF
  fi
  cat << EOF
tags: ['medeo-apk', 'medeo-apk-${SHA}', 'medeo-tag-${BUILD_TAG}', 'medeo-key-${KEY_ID}']
timeout: '2700s'
queueTtl: '1800s'
options:
  logging: CLOUD_LOGGING_ONLY
EOF
} > "$CFG"

# 5) Іске қосу: ең қуатты машинадан бастаймыз (32 ядро → 8 ядро → әдепкі).
#    Машина берілмесе не 4 минуттан артық кезекте тұрса — келесісіне ауысамыз.
MACHINES=(e2-highcpu-32 e2-highcpu-8 "")
i=0
while [ "$i" -lt "${#MACHINES[@]}" ]; do
  MT="${MACHINES[$i]}"
  BID="$(gcloud builds submit "${ROOT}/mobile" --config="$CFG" --async --format='value(id)' --quiet ${MT:+--machine-type=$MT} 2>"$WORK/submit-err" | tail -n 1 | tr -d '[:space:]' || true)"
  if [ -z "$BID" ]; then
    say "ℹ ${MT:-әдепкі} машина берілмеді: $(grep -v '^$' "$WORK/submit-err" | tail -n 1)"
    i=$((i + 1)); continue
  fi
  say "▶ Бұлтта жинау басталды · машина: ${MT:-әдепкі} · versionCode ${VC}"
  say "🔗 Cloud Build: https://console.cloud.google.com/cloud-build/builds/${BID}?project=${PROJECT}"
  rc=0
  CAN_REQUEUE=0; [ -n "$MT" ] && CAN_REQUEUE=1
  watch_build apk "$BID" "$BUILD_TAG" "$SHA" "$KEY_ID" "$CAN_REQUEUE" || rc=$?
  case "$rc" in
    0) exit 0 ;;
    3) say "ℹ ${MT} машинасы $(fmt_dur "$QUEUE_MAX_S") бойы берілмеді — кішірек машинамен қайта жіберемін."
       gcloud builds cancel "$BID" --quiet >/dev/null 2>&1 || true
       i=$((i + 1)); continue ;;
    4) exit 0 ;;
    *) exit 1 ;;
  esac
done
say "❌ Cloud Build іске қосылмады:"
grep -v '^$' "$WORK/submit-err" | tail -n 8 || true
exit 1
