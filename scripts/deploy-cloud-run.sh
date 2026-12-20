#!/usr/bin/env bash
# Builds the website and puts it on Google Cloud Run behind Firebase Hosting.
# First time: follow docs/CLOUD_RUN_SETUP.md. This changes the live site.
set -euo pipefail
cd "$(dirname "$0")/.."

PROJECT="${PROJECT:-the-kada}"
REGION=asia-south1 # Mumbai. Also set in firebase.json.
SERVICE=kadaledger
IMAGE="$REGION-docker.pkg.dev/$PROJECT/$SERVICE/web:$(git rev-parse --short HEAD)"

# Public ids, not secrets.
GOOGLE_WEB_ID="${GOOGLE_WEB_ID:-530019096016-jl7l22rsc6tq2loirit23jca6mm2g7q7.apps.googleusercontent.com}"
GOOGLE_IOS_ID="${GOOGLE_IOS_ID:-530019096016-pcikirph7cme21aktjr1a0cgtdt2m5jg.apps.googleusercontent.com}"
APPLE_SERVICES_ID="${APPLE_SERVICES_ID:-}"
RAZORPAY_KEY_ID="${RAZORPAY_KEY_ID:-}"

if [ -n "$(git status --porcelain)" ]; then echo "Commit your changes first." >&2; exit 1; fi
read -r -p "Deploy $(git rev-parse --short HEAD) to $SERVICE in project $PROJECT? [y/N] " ok
[ "$ok" = y ] || exit 1

gcloud builds submit . --project "$PROJECT" --config cloudbuild.yaml \
  --substitutions "_IMAGE=$IMAGE,_GOOGLE_CLIENT_ID=$GOOGLE_WEB_ID,_APPLE_SERVICES_ID=$APPLE_SERVICES_ID,_RAZORPAY_KEY_ID=$RAZORPAY_KEY_ID"

# max-instances caps the cost. 2 hops: Firebase Hosting, then Cloud Run (lib/rate-limit.ts).
gcloud run deploy "$SERVICE" --project "$PROJECT" --region "$REGION" --image "$IMAGE" \
  --allow-unauthenticated --cpu 1 --memory 512Mi --concurrency 40 --min-instances 0 --max-instances 3 --timeout 60 \
  --set-env-vars "FIREBASE_PROJECT_ID=$PROJECT,TRUSTED_PROXY_HOPS=2,NEXT_PUBLIC_GOOGLE_CLIENT_ID=$GOOGLE_WEB_ID,GOOGLE_SIGN_IN_CLIENT_IDS=$GOOGLE_IOS_ID,NEXT_PUBLIC_APPLE_SERVICES_ID=$APPLE_SERVICES_ID,RAZORPAY_KEY_ID=$RAZORPAY_KEY_ID" \
  --set-secrets "JWT_SECRET=JWT_SECRET:latest,FIREBASE_CLIENT_EMAIL=FIREBASE_CLIENT_EMAIL:latest,FIREBASE_PRIVATE_KEY=FIREBASE_PRIVATE_KEY:latest,RAZORPAY_KEY_SECRET=RAZORPAY_KEY_SECRET:latest"

# Always last: it clears the CDN, which otherwise keeps the old pages. Only hosting, never the database rules.
firebase deploy --only hosting --project "$PROJECT"
