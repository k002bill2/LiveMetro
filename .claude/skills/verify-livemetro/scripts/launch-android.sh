#!/usr/bin/env bash
# Android 실기기(VERIFY_ANDROID_SERIAL)에서 LiveMetro 를 띄운다. 모드 두 가지:
#   installed — 기기에 이미 설치된 com.livemetro.app 을 그대로 실행한다. **worktree 코드가 아니라 설치본을 검증한다.**
#   debug     — build-android.sh 의 Debug APK 를 install -r 로 덮어쓴 뒤 Metro + adb reverse 로 worktree JS 를 붙인다.
#   사용: scripts/launch-android.sh                         VERIFY_ANDROID_MODE=auto(기본): APK 가 있으면 install -r 을
#                                                           시도하고, 실패하면(서명·versionCode 불일치) installed 로 간다
#         VERIFY_ANDROID_MODE=installed scripts/launch-android.sh   설치 시도 없이 설치본 구동
#         VERIFY_ANDROID_MODE=debug scripts/launch-android.sh       설치 실패 시 installed 로 내려가지 않고 중단
# 앱 데이터를 지우는 명령(uninstall·pm clear·install -d)은 쓰지 않는다. 설치 실패 = 설치본 구동.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
cd "$REPO_ROOT"
mkdir -p "$STATE_DIR" "$OUT_DIR"
load_android_state

if [ -n "${METRO_PID:-}" ] && kill -0 "$METRO_PID" 2>/dev/null; then
  die "이 스킬이 띄운 Android Metro(PID $METRO_PID)가 살아 있다 → VERIFY_PLATFORM=android scripts/cleanup.sh 후 다시"
fi
command -v adb >/dev/null || die "adb 없음 (Android SDK platform-tools 를 PATH 에)"
[ "$(adb_s get-state 2>/dev/null)" = "device" ] || die "기기 $ANDROID_SERIAL_ID 미연결 — adb devices 확인"

FOREIGN="$(foreign_uia2_forwards)"
[ -z "$FOREIGN" ] || die "다른 uiautomator2 세션이 이 기기를 잡고 있다(adb forward: $FOREIGN) — 동시 조작 금지. 끝난 뒤 다시"

# 화면은 깨우기만 한다. 보안 잠금(PIN·패턴·생체)은 사람이 푼다 — 에이전트는 잠금 정보를 입력하지 않는다.
adb_s shell input keyevent KEYCODE_WAKEUP
if android_keyguard_showing; then adb_s shell wm dismiss-keyguard >/dev/null 2>&1 || true; sleep 1; fi
android_keyguard_showing && die "BLOCKED: 기기 잠금 화면 — 사람이 잠금을 해제한 뒤 다시(보안 잠금은 dismiss-keyguard 로 풀리지 않는다)"

adb_s shell pm path "$BUNDLE_ID" >/dev/null 2>&1 || die "$BUNDLE_ID 미설치 — 이 스킬은 앱을 새로 설치하지 않는다"

MODE="${VERIFY_ANDROID_MODE:-auto}"
INSTALL_RESULT="skipped"
case "$MODE" in
  auto|debug)
    if [ -f "$APK_PATH" ]; then
      log "install -r $APK_PATH (uninstall·-d 없이)"
      if OUT="$(adb_s install -r "$APK_PATH" 2>&1)"; then
        INSTALL_RESULT="ok"; MODE="debug"
      else
        INSTALL_RESULT="$(printf '%s' "$OUT" | grep -oE 'INSTALL_[A-Z_]+' | head -1)"
        log "install 실패: ${INSTALL_RESULT:-$OUT} — 설치본은 그대로 둔다"
        [ "$MODE" = "debug" ] && die "VERIFY_ANDROID_MODE=debug 인데 설치 실패(${INSTALL_RESULT:-?})"
        MODE="installed"
      fi
    else
      [ "$MODE" = "debug" ] && die "Debug APK 없음: $APK_PATH → scripts/build-android.sh"
      MODE="installed"
    fi;;
  installed) ;;
  *) die "VERIFY_ANDROID_MODE 는 auto|installed|debug";;
esac
VERSION="$(android_version)"

METRO_PID=""; PORT=""; REVERSE_PORT=""
if [ "$MODE" = "debug" ]; then
  PORT="${VERIFY_METRO_PORT:-$(first_free_port 8081 8090 || true)}"
  [ -n "$PORT" ] || die "8081~8090 이 전부 사용 중"
  port_in_use "$PORT" && die "포트 $PORT 사용 중 — 다른 VERIFY_METRO_PORT 를 지정"
  log "Metro 기동: 포트 $PORT, 로그 $ANDROID_METRO_LOG"
  : >"$ANDROID_METRO_LOG"
  set -m
  EXPO_NO_METRO_LAZY=1 CI=1 "$REPO_ROOT/node_modules/.bin/expo" start --dev-client --port "$PORT" >>"$ANDROID_METRO_LOG" 2>&1 &
  METRO_PID=$!
  set +m
fi
cat >"$ANDROID_STATE_FILE" <<EOF
PLATFORM=android
ANDROID_MODE=$MODE
ANDROID_SERIAL_STATE=$ANDROID_SERIAL_ID
INSTALLED_VERSION=$VERSION
INSTALL_RESULT=$INSTALL_RESULT
METRO_PID=$METRO_PID
METRO_PORT=$PORT
REVERSE_PORT=
EOF

if [ "$MODE" = "debug" ]; then
  for _ in $(seq 1 120); do
    curl -s "http://127.0.0.1:$PORT/status" 2>/dev/null | grep -q 'packager-status:running' && break
    kill -0 "$METRO_PID" 2>/dev/null || { tail -30 "$ANDROID_METRO_LOG" >&2; die "Metro 가 기동 중 종료됨"; }
    sleep 1
  done
  curl -s "http://127.0.0.1:$PORT/status" | grep -q 'packager-status:running' || die "Metro 120초 내 미응답"
  adb_s reverse "tcp:$PORT" "tcp:$PORT" >/dev/null
  REVERSE_PORT="$PORT"
  sed -i '' "s/^REVERSE_PORT=.*/REVERSE_PORT=$PORT/" "$ANDROID_STATE_FILE"
  URL="$APP_SCHEME://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A$PORT"
  log "adb reverse tcp:$PORT, am start VIEW $URL"
  adb_s shell am start -a android.intent.action.VIEW -d "'$URL'" "$BUNDLE_ID" >/dev/null
  for _ in $(seq 1 300); do grep -q 'Android Bundled' "$ANDROID_METRO_LOG" && break; sleep 1; done
  grep -q 'Android Bundled' "$ANDROID_METRO_LOG" || { tail -30 "$ANDROID_METRO_LOG" >&2; die "300초 내 'Android Bundled' 없음"; }
  log "$(grep 'Android Bundled' "$ANDROID_METRO_LOG" | tail -1)"
else
  log "MODE=installed — worktree 코드가 아니라 기기 설치본 $BUNDLE_ID $VERSION 을 검증한다 (install: $INSTALL_RESULT)"
  adb_s shell am start -n "$BUNDLE_ID/$APP_ACTIVITY" >/dev/null
fi

for _ in $(seq 1 30); do
  [ -n "$(android_app_pid)" ] && android_focus | grep -qF "$BUNDLE_ID" && break
  sleep 1
done
[ -n "$(android_app_pid)" ] || die "앱 프로세스가 뜨지 않았다"
android_focus | grep -qF "$BUNDLE_ID" || die "앱이 전면이 아니다: $(android_focus)"
adb_s exec-out screencap -p >"$OUT_DIR/launch-android.png" 2>/dev/null || true
log "LAUNCH OK (android, $MODE, $VERSION) — 스크린샷 $OUT_DIR/launch-android.png. 다음: VERIFY_PLATFORM=android scripts/doctor.sh"
