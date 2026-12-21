#!/usr/bin/env bash
# Бір рет, Cloud Shell-де (momyn-t1 иесі): терминал-боттың сервис аккаунтына Halal APK жинау құқығын береді.
#   bash setup.sh medeo-termbot@jazl-platform.iam.gserviceaccount.com
set -euo pipefail
P=momyn-t1
BOT="${1:-medeo-termbot@jazl-platform.iam.gserviceaccount.com}"
gcloud services enable cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com --project "$P"
for R in roles/cloudbuild.builds.editor roles/storage.admin roles/artifactregistry.admin roles/serviceusage.serviceUsageConsumer roles/logging.viewer; do
  gcloud projects add-iam-policy-binding "$P" --member="serviceAccount:${BOT}" --role="$R" --condition=None --quiet >/dev/null
  echo "✓ $R"
done
# Жинау аккаунты: құпияларды оқиды; бот оның атынан жинауды бастай алады.
BSA="$(gcloud builds get-default-service-account --project "$P" --format='value(serviceAccountEmail)')"; BSA="${BSA##*/}"
gcloud iam service-accounts add-iam-policy-binding "$BSA" --project "$P" --member="serviceAccount:${BOT}" --role=roles/iam.serviceAccountUser --quiet >/dev/null
for S in ANDROID_KEYSTORE_B64 ANDROID_KEYSTORE_PASS ANDROID_KEY_ALIAS ANDROID_KEY_PASS GOOGLE_MAPS_ANDROID_KEY; do
  gcloud secrets add-iam-policy-binding "$S" --project "$P" --member="serviceAccount:${BSA}" --role=roles/secretmanager.secretAccessor --quiet >/dev/null
  echo "✓ $S → жинау аккаунты"
done
for R in roles/artifactregistry.writer roles/storage.objectAdmin roles/logging.logWriter; do
  gcloud projects add-iam-policy-binding "$P" --member="serviceAccount:${BSA}" --role="$R" --condition=None --quiet >/dev/null
done
echo "Дайын. Енді ботта «🕌 Halal APK» басыңыз."
