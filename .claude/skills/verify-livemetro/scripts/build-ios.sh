#!/usr/bin/env bash
# iOS 시뮬레이터용 Debug 빌드(dev client)를 이 체크아웃의 ios/build 에 만든다.
#   사용: GOOGLE_SERVICES_INFO_PLIST=/abs/path/GoogleService-Info.plist scripts/build-ios.sh
# expo run:ios 를 쓰지 않는 이유: 에이전트 셸에서는 'id of app "Simulator"' 조회(osascript)가
# 실패해 빌드 전에 CommandError 로 끝난다. prebuild + xcodebuild 를 직접 부른다.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
cd "$REPO_ROOT"

if [ -z "${GOOGLE_SERVICES_INFO_PLIST:-}" ] && [ ! -f "$REPO_ROOT/GoogleService-Info.plist" ]; then
  die "GoogleService-Info.plist 가 없다(gitignored). GOOGLE_SERVICES_INFO_PLIST=<절대경로> 로 기존 파일을 가리켜라. 없으면 prebuild 가 'Path to GoogleService-Info.plist is not defined' 로 실패한다."
fi

mkdir -p "$STATE_DIR"
BUILD_LOG="$STATE_DIR/xcodebuild.log"

if [ ! -d "$REPO_ROOT/ios/Pods" ] || [ ! -d "$REPO_ROOT/ios/LiveMetro.xcworkspace" ]; then
  log "ios/ 가 없거나 Pods 가 없다 → expo prebuild --clean (pod install 포함)"
  CI=1 npx expo prebuild --platform ios --clean
fi

log "xcodebuild Debug (iphonesimulator, $UDID) → $BUILD_LOG"
if ! xcodebuild -workspace ios/LiveMetro.xcworkspace -scheme LiveMetro -configuration Debug \
    -sdk iphonesimulator -destination "id=$UDID" -derivedDataPath ios/build build >"$BUILD_LOG" 2>&1; then
  grep -nE "error:|BUILD FAILED" "$BUILD_LOG" | tail -20 >&2 || true
  die "xcodebuild 실패 — 전체 로그: $BUILD_LOG"
fi
[ -d "$APP_PATH" ] || die "빌드는 끝났지만 $APP_PATH 가 없다"
log "BUILD OK: $APP_PATH"
