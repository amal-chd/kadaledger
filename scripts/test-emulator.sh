#!/usr/bin/env bash
# Runs the Firestore-emulator integration tests (demo project; never touches real Firebase).
set -euo pipefail
if ! java -version >/dev/null 2>&1; then
  for jdk in /opt/homebrew/opt/openjdk@21 /usr/local/opt/openjdk@21; do
    if [ -x "$jdk/bin/java" ]; then export JAVA_HOME="$jdk"; export PATH="$jdk/bin:$PATH"; break; fi
  done
fi
java -version >/dev/null 2>&1 || { echo "Java 21 is required for the Firestore emulator (brew install openjdk@21)"; exit 2; }
exec npx firebase emulators:exec --only firestore,storage --project demo-kadaledger \
  "NODE_OPTIONS=--experimental-vm-modules npx jest -c jest.emulator.config.js --runInBand $*"
