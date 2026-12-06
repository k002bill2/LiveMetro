#!/usr/bin/env bash
# Android 정리 — cleanup.sh 가 VERIFY_PLATFORM=android 일 때 부른다.
# 이 스킬이 띄운 Metro(기록된 PID 그룹)·건 adb reverse 만 해제하고, 앱은 지우지 않고 홈 키로 백그라운드에 둔다
# (전면에 두면 30초마다 서울 API 를 폴링한다). 앱 종료(force-stop)·삭제는 하지 않는다.
set -uo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
load_android_state

if [ -n "${METRO_PID:-}" ] && kill -0 "$METRO_PID" 2>/dev/null; then
  CMD="$(ps -o command= -p "$METRO_PID" 2>/dev/null)"
  case "$CMD" in
    *expo*start*)
      log "Metro 종료: PID $METRO_PID (프로세스 그룹)"
      kill -TERM -- "-$METRO_PID" 2>/dev/null || kill -TERM "$METRO_PID" 2>/dev/null
      for _ in $(seq 1 10); do kill -0 "$METRO_PID" 2>/dev/null || break; sleep 1; done
      kill -0 "$METRO_PID" 2>/dev/null && { kill -KILL -- "-$METRO_PID" 2>/dev/null || kill -KILL "$METRO_PID"; }
      ;;
    *) log "PID $METRO_PID 는 expo start 가 아니다 — 건드리지 않음";;
  esac
else
  log "살아 있는 Android Metro 없음"
fi

if [ "$(adb_s get-state 2>/dev/null)" = "device" ]; then
  if [ -n "${REVERSE_PORT:-}" ]; then
    adb_s reverse --remove "tcp:$REVERSE_PORT" 2>/dev/null && log "adb reverse 해제: tcp:$REVERSE_PORT" || log "adb reverse tcp:$REVERSE_PORT 이미 없음"
  fi
  if android_focus | grep -qF "$BUNDLE_ID"; then
    adb_s shell input keyevent KEYCODE_HOME && log "앱을 백그라운드로(KEYCODE_HOME) — 삭제·종료하지 않음"
  fi
else
  log "기기 $ANDROID_SERIAL_ID 미연결 — adb 정리 생략"
fi

rm -f "$ANDROID_STATE_FILE"
log "CLEANUP OK (android) — 증거는 유지: $OUT_DIR"
