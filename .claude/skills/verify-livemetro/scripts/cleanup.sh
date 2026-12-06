#!/usr/bin/env bash
# 이 스킬이 띄운 것만 정리한다: Metro(기록된 PID 의 프로세스 그룹), 이 스킬이 부팅한 시뮬레이터.
#   사용: scripts/cleanup.sh            앱 종료 + Metro 종료 + (우리가 부팅했으면) 시뮬레이터 shutdown
#         VERIFY_KEEP_SIM=1 scripts/cleanup.sh   시뮬레이터는 켜 둔다
#         VERIFY_PLATFORM=android scripts/cleanup.sh   → cleanup-android.sh (실기기)
# 이름으로 kill 하지 않는다. 증거($OUT_DIR)는 지우지 않는다. Appium 은 wdio 서비스가 세션 종료 시 내린다.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
# Android 실기기는 별도 스크립트(상태 파일도 분리). iOS 경로는 아래 그대로.
[ "${VERIFY_PLATFORM:-ios}" = "android" ] && exec "$SKILL_DIR/scripts/cleanup-android.sh" "$@"
load_state

if [ -n "${METRO_PID:-}" ] && kill -0 "$METRO_PID" 2>/dev/null; then
  CMD="$(ps -o command= -p "$METRO_PID" 2>/dev/null)"
  case "$CMD" in
    *expo*start*)
      log "Metro 종료: PID $METRO_PID (프로세스 그룹)"
      kill -TERM -- "-$METRO_PID" 2>/dev/null || kill -TERM "$METRO_PID" 2>/dev/null
      for _ in $(seq 1 10); do kill -0 "$METRO_PID" 2>/dev/null || break; sleep 1; done
      kill -0 "$METRO_PID" 2>/dev/null && { log "TERM 무시 → KILL"; kill -KILL -- "-$METRO_PID" 2>/dev/null || kill -KILL "$METRO_PID"; }
      ;;
    *) log "PID $METRO_PID 는 expo start 가 아니다($CMD) — PID 재사용으로 보고 건드리지 않음";;
  esac
else
  log "살아 있는 Metro 없음"
fi
if [ -n "${METRO_PORT:-}" ] && port_in_use "$METRO_PORT"; then
  log "경고: 포트 $METRO_PORT 아직 LISTEN — 다른 프로세스일 수 있어 건드리지 않음"
fi

if [ "$(sim_state)" = "Booted" ]; then
  xcrun simctl terminate "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 && log "앱 종료: $BUNDLE_ID" || true
  if [ "${BOOTED_BY_VERIFY:-0}" = "1" ] && [ "${VERIFY_KEEP_SIM:-0}" != "1" ]; then
    log "시뮬레이터 shutdown: $UDID (launch-ios.sh 가 부팅했음)"
    xcrun simctl shutdown "$UDID"
  else
    log "시뮬레이터 유지 (이 스킬이 부팅하지 않았거나 VERIFY_KEEP_SIM=1)"
  fi
fi

rm -f "$STATE_FILE"
log "CLEANUP OK — 증거는 유지: $OUT_DIR"
