#!/usr/bin/env bash
# Local development stack: Firestore emulator (demo project) + seeded demo shop + Next.js API.
# The iOS simulator reaches it at http://localhost:3100. Never touches real Firebase.
set -euo pipefail
cd "$(dirname "$0")/../.."
PORT="${PORT:-3100}"
if ! java -version >/dev/null 2>&1; then
  for jdk in /opt/homebrew/opt/openjdk@21 /usr/local/opt/openjdk@21; do
    if [ -x "$jdk/bin/java" ]; then export JAVA_HOME="$jdk"; export PATH="$jdk/bin:$PATH"; break; fi
  done
fi
exec npx firebase emulators:exec --only firestore,storage --project demo-kadaledger \
  "npx ts-node -O '{\"module\":\"commonjs\",\"moduleResolution\":\"node\"}' scripts/dev/seed-emulator.ts && NEXT_DIST_DIR=.next-local FIREBASE_PROJECT_ID=demo-kadaledger npx next dev --webpack -p $PORT"
