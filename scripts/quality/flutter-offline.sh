#!/usr/bin/env bash
# Diagnostic fallback for macOS runners that cannot bind the Dart VM service.
# Requires the cached Flutter SDK, resolved packages and built unit_test_assets.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
cd "$here/../../mobile"
: "${FLUTTER_ROOT:?Point FLUTTER_ROOT to the Flutter SDK}"
export FLUTTER_TEST=true
cache="$FLUTTER_ROOT/bin/cache"
dart="$cache/dart-sdk/bin"
engine="$cache/artifacts/engine"
host="$engine/darwin-x64"
test -x "$host/flutter_tester" || { echo "Missing cached macOS test engine"; exit 2; }
test -f .dart_tool/package_config.json && test -d build/unit_test_assets || { echo "Resolve packages and build test assets first"; exit 2; }
tmp=$(mktemp -d "${TMPDIR:-/tmp}/kada-tests.XXXXXX")
trap 'rm -rf "$tmp"' EXIT
if (( $# == 0 )); then set -- test/*_test.dart; fi
for suite in "$@"; do
  echo "$suite"
  uri=$(python3 -c 'import pathlib,sys; print(pathlib.Path(sys.argv[1]).resolve(strict=True).as_uri())' "$suite")
  sed "s|FILE_PATH|$uri|" "$here/flutter-runner.dart.in" > "$tmp/runner.dart"
  "$dart/dartaotruntime" "$host/frontend_server_aot.dart.snapshot" \
    --sdk-root "$engine/common/flutter_patched_sdk/" --target=flutter --no-print-incremental-dependencies \
    --packages="$PWD/.dart_tool/package_config.json" --output-dill="$tmp/tests.dill" \
    -Ddart.vm.product=false -Ddart.vm.profile=false --enable-asserts "$tmp/runner.dart"
  "$host/flutter_tester" --disable-vm-service --enable-checked-mode --disable-asset-fonts \
    --non-interactive --enable-software-rendering --flutter-assets-dir="$PWD/build/unit_test_assets" \
    --icu-data-file-path="$host/icudtl.dat" "$tmp/tests.dill"
done
