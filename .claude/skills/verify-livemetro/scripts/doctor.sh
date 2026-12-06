#!/usr/bin/env bash
# 읽기 전용 상태 점검: "지금 이 인스턴스를 조작해도 되는가?"
#   사용: scripts/doctor.sh        → 항목별 OK/FAIL/INFO, 전부 OK 면 exit 0, 하나라도 FAIL 이면 exit 1
#         VERIFY_PLATFORM=android scripts/doctor.sh   → doctor-android.sh (실기기)
# 아무것도 시작·종료·수정하지 않는다.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
# Android 실기기는 별도 스크립트(상태 파일도 분리). iOS 경로는 아래 그대로.
[ "${VERIFY_PLATFORM:-ios}" = "android" ] && exec "$SKILL_DIR/scripts/doctor-android.sh" "$@"
load_state
FAILS=0
ok()   { printf 'OK    %s\n' "$*"; }
fail() { printf 'FAIL  %s\n' "$*"; FAILS=$((FAILS + 1)); }
info() { printf 'INFO  %s\n' "$*"; }

NODE_V="$(node --version 2>/dev/null || echo none)"
case "$NODE_V" in
  none) fail "node 없음 — VERIFY_NODE_BIN 또는 PATH 확인";;
  "v$NVMRC_VERSION") ok "node $NODE_V (.nvmrc 일치)";;
  *) info "node $NODE_V (.nvmrc=$NVMRC_VERSION 아님 — v24.12.0 에서 동작 실측. 이상하면 버전부터 의심)";;
esac

if [ -d "$APP_PATH" ]; then
  ok "앱 빌드 존재: $APP_PATH"
else
  fail "앱 빌드 없음: $APP_PATH → scripts/build-ios.sh"
fi
if [ -n "${GOOGLE_SERVICES_INFO_PLIST:-}" ] || [ -f "$REPO_ROOT/GoogleService-Info.plist" ]; then
  info "GoogleService-Info.plist 경로 확인됨(재빌드 가능)"
else
  info "GoogleService-Info.plist 미지정 — 재빌드(prebuild) 시 GOOGLE_SERVICES_INFO_PLIST 필요"
fi

SIM="$(sim_state)"
if [ "$SIM" = "Booted" ]; then ok "시뮬레이터 $UDID Booted (iOS $(sim_runtime))"; else fail "시뮬레이터 $UDID 상태='${SIM:-없음}' → scripts/launch-ios.sh"; fi

if [ "$SIM" = "Booted" ]; then
  if xcrun simctl get_app_container "$UDID" "$BUNDLE_ID" >/dev/null 2>&1; then
    ok "앱 설치됨: $BUNDLE_ID"
  else
    fail "앱 미설치: $BUNDLE_ID"
  fi
  APP_LINE="$(xcrun simctl spawn "$UDID" launchctl list 2>/dev/null | grep -F "UIKitApplication:$BUNDLE_ID" | head -1)"
  APP_PID="$(printf '%s' "$APP_LINE" | awk '{print $1}')"
  if [ -n "$APP_PID" ] && [ "$APP_PID" != "-" ]; then
    ok "앱 프로세스 실행 중 (pid $APP_PID)"
  else
    fail "앱 프로세스 미실행 → scripts/launch-ios.sh (Metro 가 살아 있으면 cleanup 후 재실행)"
  fi
fi

FOREIGN="$(foreign_driver_pids)"
if [ -n "$FOREIGN" ]; then
  fail "다른 Appium/WDA(xcodebuild pid $FOREIGN)가 이 시뮬레이터를 구동 중 — 동시 조작 금지. 끝날 때까지 기다리거나 소유자 확인(죽이지 말 것)"
else
  ok "이 시뮬레이터를 구동 중인 다른 WDA 없음"
fi

if [ -z "${METRO_PID:-}" ]; then
  fail "Metro 상태 파일 없음($STATE_FILE) — 이 스킬이 띄운 Metro 가 없다"
elif ! kill -0 "$METRO_PID" 2>/dev/null; then
  fail "Metro PID $METRO_PID 종료됨 (상태 파일이 낡음 → scripts/cleanup.sh)"
else
  CMD="$(ps -o command= -p "$METRO_PID" 2>/dev/null)"
  case "$CMD" in
    *expo*start*) ok "Metro PID $METRO_PID 는 우리 프로세스 (expo start, 포트 $METRO_PORT)";;
    *) fail "PID $METRO_PID 가 expo start 가 아니다: $CMD";;
  esac
  if curl -s "http://127.0.0.1:$METRO_PORT/status" 2>/dev/null | grep -q 'packager-status:running'; then
    ok "Metro 응답 http://127.0.0.1:$METRO_PORT/status"
  else
    fail "Metro 포트 $METRO_PORT 무응답"
  fi
  if grep -q 'iOS Bundled' "$METRO_LOG" 2>/dev/null; then
    ok "JS 번들 제공됨: $(grep 'iOS Bundled' "$METRO_LOG" | tail -1 | tr -s ' ' | cut -c1-80)"
  else
    fail "Metro 로그에 'iOS Bundled' 없음 — 앱이 Metro 에 연결되지 않았다"
  fi
fi

if port_in_use "${VERIFY_APPIUM_PORT:-4723}"; then
  info "Appium 포트 ${VERIFY_APPIUM_PORT:-4723} 사용 중 — drive.sh 가 4724~4730 중 빈 포트를 고른다"
else
  info "Appium 포트 ${VERIFY_APPIUM_PORT:-4723} 비어 있음"
fi

if [ "$FAILS" -eq 0 ]; then echo "DOCTOR: HEALTHY"; exit 0; fi
echo "DOCTOR: UNHEALTHY ($FAILS FAIL)"; exit 1
