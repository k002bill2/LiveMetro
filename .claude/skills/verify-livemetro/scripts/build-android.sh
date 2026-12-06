#!/usr/bin/env bash
# Android Debug APK(dev client)를 이 체크아웃의 android/ 에 만든다. 설치는 하지 않는다(launch-android.sh 몫).
#   사용: GOOGLE_SERVICES_JSON=/abs/path/google-services.json scripts/build-android.sh
# expo run:android 를 쓰지 않는 이유: 빌드 뒤 설치까지 하고, 서명이 다른 설치본이 있으면 삭제(uninstall)를
# 제안·시도할 수 있다 — 실기기 데이터 보호를 위해 prebuild + gradlew 만 부른다.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
cd "$REPO_ROOT"

if [ -z "${GOOGLE_SERVICES_JSON:-}" ] && [ ! -f "$REPO_ROOT/google-services.json" ]; then
  die "google-services.json 이 없다(gitignored). GOOGLE_SERVICES_JSON=<절대경로> 로 기존 파일을 가리켜라(복사·커밋 금지)."
fi
[ -x "$VERIFY_JAVA_HOME/bin/java" ] || die "JDK 17 없음: $VERIFY_JAVA_HOME (VERIFY_JAVA_HOME 로 지정). 기본 JDK 11 로는 RN 0.83 Gradle 이 돌지 않는다"
export JAVA_HOME="$VERIFY_JAVA_HOME"
export ANDROID_HOME="$VERIFY_ANDROID_HOME"
[ -d "$ANDROID_HOME/platform-tools" ] || die "Android SDK 없음: $ANDROID_HOME (VERIFY_ANDROID_HOME 로 지정)"

mkdir -p "$STATE_DIR"
GRADLE_LOG="$STATE_DIR/gradle.log"

if [ ! -x "$REPO_ROOT/android/gradlew" ]; then
  log "android/ 가 없다 → expo prebuild --platform android --clean"
  CI=1 npx expo prebuild --platform android --clean
fi

# 기본은 실기기 ABI 하나만(arm64-v8a). 4개 ABI 전부 빌드하면 네이티브(CMake) 단계가 몇 배 길어진다.
ARCHS="${VERIFY_ANDROID_ARCHS:-arm64-v8a}"
log "gradlew assembleDebug (ABI $ARCHS, JAVA_HOME=$JAVA_HOME) → $GRADLE_LOG"
if ! (cd android && ./gradlew assembleDebug --console=plain -PreactNativeArchitectures="$ARCHS") >"$GRADLE_LOG" 2>&1; then
  grep -nE "FAILURE|What went wrong|error:" "$GRADLE_LOG" | tail -20 >&2 || true
  die "gradle 실패 — 전체 로그: $GRADLE_LOG"
fi
[ -f "$APK_PATH" ] || die "빌드는 끝났지만 $APK_PATH 가 없다"
log "BUILD OK: $APK_PATH"
