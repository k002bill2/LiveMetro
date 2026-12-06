#!/usr/bin/env bash
# Android 실기기 읽기 전용 점검 — doctor.sh 가 VERIFY_PLATFORM=android 일 때 부른다.
# 아무것도 시작·종료·수정하지 않는다. 전부 OK 면 exit 0, 하나라도 FAIL 이면 exit 1.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
load_android_state
FAILS=0
ok()   { printf 'OK    %s\n' "$*"; }
fail() { printf 'FAIL  %s\n' "$*"; FAILS=$((FAILS + 1)); }
info() { printf 'INFO  %s\n' "$*"; }

NODE_V="$(node --version 2>/dev/null || echo none)"
[ "$NODE_V" = none ] && fail "node 없음 — VERIFY_NODE_BIN 또는 PATH 확인" || info "node $NODE_V"

if ! command -v adb >/dev/null; then
  fail "adb 없음"; echo "DOCTOR: UNHEALTHY ($FAILS FAIL)"; exit 1
fi
if [ "$(adb_s get-state 2>/dev/null)" = "device" ]; then
  ok "기기 $ANDROID_SERIAL_ID 연결됨 ($(adb_s shell getprop ro.product.model | tr -d '\r'), Android $(adb_s shell getprop ro.build.version.release | tr -d '\r'))"
else
  fail "기기 $ANDROID_SERIAL_ID 미연결 — adb devices"; echo "DOCTOR: UNHEALTHY ($FAILS FAIL)"; exit 1
fi

if android_awake && ! android_keyguard_showing; then
  ok "화면 켜짐·잠금 해제"
else
  fail "화면 꺼짐 또는 잠금 화면 — 사람이 잠금 해제 후 scripts/launch-android.sh (보안 잠금은 자동으로 풀지 않는다)"
fi

if adb_s shell pm path "$BUNDLE_ID" >/dev/null 2>&1; then
  if android_debuggable; then KIND="debuggable"; else KIND="release(비 debuggable)"; fi
  ok "앱 설치됨: $BUNDLE_ID $(android_version) [$KIND]"
else
  fail "앱 미설치: $BUNDLE_ID"
fi

APP_PID="$(android_app_pid)"
[ -n "$APP_PID" ] && ok "앱 프로세스 실행 중 (pid $APP_PID)" || fail "앱 프로세스 미실행 → scripts/launch-android.sh"
FOCUS="$(android_focus)"
if printf '%s' "$FOCUS" | grep -qF "$BUNDLE_ID"; then ok "앱이 전면(포커스)"; else fail "앱이 전면이 아니다:${FOCUS# *} → scripts/launch-android.sh"; fi

FOREIGN="$(foreign_uia2_forwards)"
if [ -n "$FOREIGN" ]; then
  fail "다른 uiautomator2 세션이 이 기기를 잡고 있다(adb forward → 기기 tcp:6790: $FOREIGN) — 동시 조작 금지, 죽이지 말 것"
else
  ok "이 기기를 잡은 다른 uiautomator2 세션 없음(tcp:6790 forward 없음)"
fi
UIA2_PID="$(adb_s shell pidof io.appium.uiautomator2.server 2>/dev/null | tr -d '\r')"
[ -n "$UIA2_PID" ] && info "기기에 uiautomator2 서버 프로세스 잔존(pid $UIA2_PID) — forward 가 없으면 세션 없음" || info "기기 uiautomator2 서버 프로세스 없음"

if [ -z "${ANDROID_MODE:-}" ]; then
  fail "Android 상태 파일 없음($ANDROID_STATE_FILE) — scripts/launch-android.sh 로 띄운 인스턴스가 아니다"
elif [ "$ANDROID_MODE" = "installed" ]; then
  info "모드 installed: 설치본 ${INSTALLED_VERSION:-?} 검증(worktree 코드 아님, install -r 결과: ${INSTALL_RESULT:-?}). Metro·adb reverse 해당 없음"
else
  info "모드 debug: worktree JS(Metro 포트 ${METRO_PORT:-?})"
  if [ -n "${METRO_PID:-}" ] && kill -0 "$METRO_PID" 2>/dev/null && ps -o command= -p "$METRO_PID" | grep -q 'expo.*start'; then
    ok "Metro PID $METRO_PID 는 우리 프로세스"
  else
    fail "Metro PID ${METRO_PID:-?} 없음/남의 프로세스 → cleanup 후 launch"
  fi
  curl -s "http://127.0.0.1:${METRO_PORT:-0}/status" 2>/dev/null | grep -q 'packager-status:running' && ok "Metro 응답" || fail "Metro 무응답"
  adb_s reverse --list 2>/dev/null | grep -q "tcp:${METRO_PORT:-0} " && ok "adb reverse tcp:$METRO_PORT" || fail "adb reverse tcp:${METRO_PORT:-?} 없음"
  grep -q 'Android Bundled' "$ANDROID_METRO_LOG" 2>/dev/null && ok "JS 번들 제공됨" || fail "Metro 로그에 'Android Bundled' 없음"
fi

if port_in_use "${VERIFY_APPIUM_PORT:-4723}"; then
  info "Appium 포트 ${VERIFY_APPIUM_PORT:-4723} 사용 중 — drive.sh 가 4724~4730 중 빈 포트를 고른다"
else
  info "Appium 포트 ${VERIFY_APPIUM_PORT:-4723} 비어 있음"
fi

if [ "$FAILS" -eq 0 ]; then echo "DOCTOR: HEALTHY"; exit 0; fi
echo "DOCTOR: UNHEALTHY ($FAILS FAIL)"; exit 1
