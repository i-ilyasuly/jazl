#!/usr/bin/env bash
# Medeo мобильді қосымшасын EAS (Expo) арқылы жинау — Cloud Shell-де (не ноутбукте gcloud бар болса).
# Expo токені тек Secret Manager-де: medeo-expo-token. Экранға шығарылмайды, файлға жазылмайды.
#   bash ops/eas.sh init      — бір рет: Expo-да «medeo» жобасын ашады, projectId-ні app.json-ға жазады (Тұранға жіберіңіз)
#   bash ops/eas.sh android   — Android сынақ нұсқасы (APK, телефонға тікелей орнатылады)
#   bash ops/eas.sh ios       — iOS (TestFlight үшін Apple Developer аккаунты керек)
#   bash ops/eas.sh status    — соңғы жинаулар және жүктеу сілтемелері
#   bash ops/eas.sh last      — соңғы Android жинауының күйі (кезектегі орны) не APK сілтемесі
#   bash ops/eas.sh maps      — Google Maps кілтін (Secret Manager: medeo-google-maps-key) EAS ортасына жазу (Android картасы)
#   bash ops/eas.sh maps-lock [SHA1 …] — кілтті тек біздің қосымшаға (medeo.app + қолтаңба SHA-1) байлау (H5 · N4).
#                               SHA-1 соңғы EAS APK-ның өзінен алынады; Play Console қолтаңбасын кейін аргумент етіп қосуға болады.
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
  android|last)
    # Патша, 2026-12-04: «APK 90 мин IN_QUEUE болып тоқтатылды». Себебі — Expo-ның ТЕГІН кезегі (low priority, бір уақытта бір жинау):
    # жинау біздің серверде емес, Expo серверінде кезек күтеді; телефон интернетіне байланысты емес. Сондықтан:
    #  • осы коммиттің жинауы кезекте/жиналып жатса — жаңасын бастамаймыз, соны бақылаймыз (қайта басу кезекті ұзартпайды);
    #  • кезектегі орны мен қалған шамалы уақыт көрсетіледі; жол тек күй өзгергенде не 10 мин сайын шығады;
    #  • бақылау 6 сағатқа дейін; бот тоқтатса да Expo-дағы жинау жалғасады → «📦 APK күйі» (bash ops/eas.sh last) соңғысын көрсетеді.
    OUT=$(mktemp); trap 'rm -f "$OUT"' EXIT
    js() { node -e 'const f=require("fs").readFileSync(process.argv[1],"utf8"); let b; try { b=JSON.parse(f) } catch { b=null } const x=Array.isArray(b)?b[0]:b; '"$1" "$OUT"; }
    page() { node -e 'const j=require("./app.json").expo; console.log("https://expo.dev/accounts/"+j.owner+"/projects/"+j.slug+"/builds/"+process.argv[1])' "$1"; }
    # Бір жол: күйі + кезек орны + шамалы уақыт (Expo береді: queuePosition, estimatedWaitTimeLeftSeconds, priority)
    line() { js 'const st={NEW:"жаңа",IN_QUEUE:"кезекте",IN_PROGRESS:"жиналып жатыр",PENDING_CANCEL:"тоқтатылуда",FINISHED:"дайын",ERRORED:"қате",CANCELED:"тоқтатылған"}[x?.status]??x?.status; const p=[st]; if (x?.queuePosition!=null) p.push("кезектегі орны "+x.queuePosition); if (x?.estimatedWaitTimeLeftSeconds>0) p.push("шамамен "+Math.ceil(x.estimatedWaitTimeLeftSeconds/60)+" мин қалды"); if (x?.status==="IN_QUEUE"&&x?.priority) p.push(x.priority==="NORMAL"||x.priority==="HIGH"?"басым кезек":"тегін кезек"); console.log(p.join(" · "))'; }
    done_msg() { js 'console.log("\n✅ Жинау дайын"+(x?.gitCommitHash?" · коммит "+x.gitCommitHash.slice(0,7):"")); if (x?.artifacts?.buildUrl) console.log("📦 APK (телефонда ашып орнатыңыз): "+x.artifacts.buildUrl)'; }
    # APK-ны жүктеп алып, жолын «📎 …» деп шығарамыз — терминал-бот файлдың өзін Telegram-ға жібереді (Патша, 2026-12-04)
    send_apk() { U=$(js 'console.log(x?.artifacts?.buildUrl??"")'); [ -n "$U" ] || return 0
      F="${TMPDIR:-/tmp}/Medeo-$(js 'console.log((x.gitCommitHash??x.id).slice(0,7))').apk"
      if curl -fsSL --retry 3 -o "$F" "$U"; then echo "📎 $F"; else echo "(APK жүктелмеді — сілтемені қолданыңыз)"; fi; }
    if [ "$1" = last ]; then
      $EAS build:list --platform android --limit 1 --json --non-interactive >"$OUT" 2>/dev/null || { echo "Expo-дан тізім алынбады"; exit 1; }
      ID=$(js 'console.log(x?.id??"")'); [ -n "$ID" ] || { echo "Android жинауы әлі жоқ"; exit 0; }
      ST=$(js 'console.log(x.status)')
      echo "🔗 Expo беті: $(page "$ID")"
      case "$ST" in FINISHED) done_msg; send_apk ;; *) echo "ℹ️ $(line) · басталғаны: $(js 'console.log(new Date(x.createdAt).toLocaleString("kk-KZ",{timeZone:"Asia/Almaty"}))')" ;; esac
      exit 0
    fi
    HEADC=$(git rev-parse HEAD); ID=""
    for S in in-progress in-queue new; do
      $EAS build:list --platform android --status "$S" --limit 10 --json --non-interactive >"$OUT" 2>/dev/null || continue
      ID=$(node -e 'const a=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const b=(Array.isArray(a)?a:[]).find(x=>x.gitCommitHash===process.argv[2]); console.log(b?.id??"")' "$OUT" "$HEADC" 2>/dev/null || true)
      [ -n "$ID" ] && { echo "♻️ Осы коммиттің жинауы Expo-да бұрыннан бар ($S) — жаңасын бастамаймын, соны бақылаймын"; break; }
      OTHER=$(node -e 'const a=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); console.log(Array.isArray(a)?a.length:0)' "$OUT" 2>/dev/null || echo 0)
      if [ "$OTHER" -gt 0 ]; then echo "⚠️ Expo-да басқа коммиттің жинауы әлі бітпеген ($S) — тегін тарифте жинаулар бірінен соң бірі жүреді"; fi
    done
    if [ -z "$ID" ]; then
      # --no-wait: Expo беті сілтемесі БІРДЕН шығады (бот оны жеке хабарлама етеді — бот үзілсе де сілтеме қалады). QR жоқ.
      $EAS build --platform android --profile preview --non-interactive --no-wait --json >"$OUT" 2> >(grep -v '[▄▀█]' >&2)
      ID=$(js 'console.log(x.id)')
    fi
    PAGE=$(page "$ID")
    echo; echo "🔗 Expo беті (жинау барысы): $PAGE"
    trap 'echo; echo "ℹ️ Бақылау тоқтады, бірақ Expo-дағы жинау тоқтаған жоқ — дайын болғанда «📦 APK күйі» батырмасы сілтемені береді"; rm -f "$OUT"; exit 143' TERM
    PST=""; SHOWN=0
    for i in $(seq 1 360); do
      $EAS build:view "$ID" --json >"$OUT" 2>/dev/null || { sleep 60; continue; }
      ST=$(js 'console.log(x?.status??"")'); L=$(line)
      NOW=$(date +%s)
      if [ "$ST" != "$PST" ] || [ $((NOW - SHOWN)) -ge 600 ]; then echo "… $(TZ=Asia/Almaty date +%H:%M) · $L"; SHOWN=$NOW; PST=$ST; fi
      case "$ST" in
        FINISHED) done_msg; send_apk; exit 0 ;;
        ERRORED|CANCELED) echo "❌ Жинау сәтсіз: $ST — себебі Expo бетінде: $PAGE"; exit 1 ;;
      esac
      sleep 60
    done
    echo "⏰ 6 сағатта бітпеді — Expo бетінен қараңыз: $PAGE (не «📦 APK күйі»)"; exit 1 ;;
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
  maps-lock)
    # H5 · N4 (Патша, 2026-12-06): кілт APK ішінде тұрады — оны кез келген адам алып, біздің есептен карта сұрай алады.
    # Шектеуден кейін Google кілтті тек medeo.app пакеті + біздің қолтаңбамен (SHA-1) келген сұраққа ғана қабылдайды.
    K=$(gcloud secrets versions access latest --secret medeo-google-maps-key 2>/dev/null) || { echo "medeo-google-maps-key құпиясы табылмады."; exit 1; }
    NAME=$(gcloud services api-keys lookup "$K" --format='value(name)' 2>/dev/null); unset K
    [ -n "$NAME" ] || { echo "Кілт Google Cloud-та табылмады (басқа жобада болуы мүмкін: gcloud config set project …)"; exit 1; }
    OUT=$(mktemp); APK=$(mktemp --suffix=.apk); trap 'rm -f "$OUT" "$APK"' EXIT
    $EAS build:list --platform android --status finished --limit 1 --json --non-interactive >"$OUT" 2>/dev/null || { echo "Expo-дан жинау тізімі алынбады"; exit 1; }
    U=$(node -e 'const a=JSON.parse(require("fs").readFileSync(process.argv[1],"utf8")); const x=Array.isArray(a)?a[0]:a; console.log(x?.artifacts?.buildUrl??"")' "$OUT")
    [ -n "$U" ] || { echo "Дайын Android жинауы жоқ — алдымен «📦 APK» жинаңыз"; exit 1; }
    curl -fsSL --retry 3 -o "$APK" "$U" || { echo "APK жүктелмеді"; exit 1; }
    SHA=$(python3 ../ops/lib/apk_sha1.py "$APK") || exit 1
    echo "EAS қолтаңбасы (SHA-1): $SHA"
    # Бұрын қосылғандары (мыс. Play Console қолтаңбасы) сақталады + аргументпен берілгендер қосылады
    OLD=$(gcloud services api-keys describe "$NAME" --format=json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log((j.restrictions?.androidKeyRestrictions?.allowedApplications??[]).filter(a=>a.packageName==="medeo.app").map(a=>a.sha1Fingerprint).join(" "))})')
    ARGS=(); SEEN=" "
    for F in $SHA $OLD "${@:2}"; do
      F=$(echo "$F" | tr 'a-f' 'A-F' | tr -d ':' | sed -E 's/(..)/\1:/g; s/:$//')
      [[ "$F" =~ ^([0-9A-F]{2}:){19}[0-9A-F]{2}$ ]] || { echo "SHA-1 дұрыс емес: $F"; exit 1; }
      case "$SEEN" in *" $F "*) continue ;; esac; SEEN="$SEEN$F "
      ARGS+=(--allowed-application="sha1_fingerprint=$F,package_name=medeo.app")
    done
    gcloud services api-keys update "$NAME" "${ARGS[@]}" --api-target=service=maps-android-backend.googleapis.com >/dev/null || { echo "Шектеу қойылмады"; exit 1; }
    echo "✅ Кілт шектелді: тек medeo.app қосымшасы ($(( ${#ARGS[@]} )) қолтаңба) және тек «Maps SDK for Android»."
    echo "   Тексеру: телефондағы Medeo-да картаны ашыңыз — бұрынғыдай көрінуі керек."
    ;;
  *) echo "Қолданылуы: bash ops/eas.sh init | android | last | ios | status | maps | maps-lock [SHA1 …]"; exit 2 ;;
esac
