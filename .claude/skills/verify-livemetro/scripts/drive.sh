#!/usr/bin/env bash
# 기능 지도(features/*.md)의 여정을 WDIO + Appium 으로 실행한다. iOS=XCUITest(시뮬레이터), Android=UiAutomator2(실기기).
#   사용: scripts/drive.sh <feature> [<feature>...]   예) scripts/drive.sh home tabs
#         scripts/drive.sh screenshot <name>          폴백: 현재 화면만 캡처(iOS simctl / Android adb screencap)
#         VERIFY_PLATFORM=android scripts/drive.sh home tabs
# feature 이름 = scripts/specs/<feature>.spec.ts. 증거는 $OUT_DIR(기본 e2e/screenshots/verify/).
# 앱은 launch-ios.sh / launch-android.sh 가 띄운 상태여야 한다(Appium 은 앱을 새로 띄우지 않고 실행 중인 앱에 붙는다).
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
cd "$REPO_ROOT"
mkdir -p "$OUT_DIR"
[ $# -ge 1 ] || die "사용: drive.sh <feature>... | drive.sh screenshot <name>"
PLATFORM="${VERIFY_PLATFORM:-ios}"
case "$PLATFORM" in ios|android) ;; *) die "VERIFY_PLATFORM 은 ios|android";; esac

if [ "$1" = "screenshot" ]; then
  NAME="${2:-manual-$(date +%H%M%S)}"
  if [ "$PLATFORM" = "android" ]; then
    adb_s exec-out screencap -p >"$OUT_DIR/$NAME.png"
  else
    xcrun simctl io "$UDID" screenshot "$OUT_DIR/$NAME.png"
  fi
  log "저장: $OUT_DIR/$NAME.png"
  exit 0
fi

DOCTOR_OUT="$OUT_DIR/doctor-before-drive.txt"
[ "$PLATFORM" = "android" ] && DOCTOR_OUT="$OUT_DIR/doctor-before-drive-android.txt"
"$SKILL_DIR/scripts/doctor.sh" >"$DOCTOR_OUT" 2>&1 \
  || { cat "$DOCTOR_OUT" >&2; die "doctor UNHEALTHY — 조작하지 않는다"; }

APPIUM_PORT="${VERIFY_APPIUM_PORT:-}"
if [ -z "$APPIUM_PORT" ]; then
  if port_in_use 4723; then APPIUM_PORT="$(first_free_port 4724 4730 || true)"; else APPIUM_PORT=4723; fi
fi
[ -n "$APPIUM_PORT" ] || die "Appium 포트 4723~4730 전부 사용 중"

if [ "$PLATFORM" = "android" ]; then
  CONF="$SKILL_DIR/scripts/wdio.verify.android.conf.ts"
  SYSTEM_PORT="${VERIFY_UIA2_SYSTEM_PORT:-$(first_free_port 8201 8299 || true)}"
  [ -n "$SYSTEM_PORT" ] || die "uiautomator2 systemPort 8201~8299 전부 사용 중"
  TARGET="Android $ANDROID_SERIAL_ID, systemPort $SYSTEM_PORT"
else
  CONF="$SKILL_DIR/scripts/wdio.verify.conf.ts"
  SIM_RUNTIME="${VERIFY_SIM_RUNTIME:-$(sim_runtime)}"
  [ -n "$SIM_RUNTIME" ] || die "시뮬레이터 $UDID 의 iOS 런타임 버전을 못 찾음"
  TARGET="iOS $SIM_RUNTIME"
fi

for f in "$@"; do
  [ -f "$SKILL_DIR/scripts/specs/$f.spec.ts" ] || die "알 수 없는 feature '$f' (있는 것: $(cd "$SKILL_DIR/scripts/specs" && ls *.spec.ts | sed 's/\.spec\.ts//' | tr '\n' ' '))"
done

# 기능마다 wdio 를 따로 실행한다. 한 번에 여러 --spec 을 주면 spec 파일마다 Appium 세션이 새로 열리고,
# 앞 세션이 띄운 WDA 가 뒤 세션 도중 SIGTERM 으로 내려가 ECONNREFUSED 127.0.0.1:8100 이 난다(2026-12-06 실측).
FAILED=()
for f in "$@"; do
  spec="$SKILL_DIR/scripts/specs/$f.spec.ts"   # 절대경로 필수: 상대경로는 wdio 가 설정 파일 폴더 기준으로 재해석해 0건 실행된다
  RUN_LOG="$OUT_DIR/wdio-$PLATFORM-$f-$(date +%Y%m%d-%H%M%S).log"
  [ "$PLATFORM" = "ios" ] && RUN_LOG="$OUT_DIR/wdio-$f-$(date +%Y%m%d-%H%M%S).log"
  log "[$f] wdio (Appium 127.0.0.1:$APPIUM_PORT, $TARGET) → $RUN_LOG"
  set +e
  VERIFY_APPIUM_PORT="$APPIUM_PORT" VERIFY_OUT="$OUT_DIR" VERIFY_SIM_UDID="$UDID" VERIFY_SIM_RUNTIME="${SIM_RUNTIME:-}" \
    VERIFY_ANDROID_SERIAL="$ANDROID_SERIAL_ID" VERIFY_UIA2_SYSTEM_PORT="${SYSTEM_PORT:-}" \
    npx wdio run "$CONF" --spec "$spec" >"$RUN_LOG" 2>&1
  RC=$?
  set -e
  grep -E "✓|✖|passing|failing|Spec Files|\[verify\]|^\[(iOS|Android).*Error:" "$RUN_LOG" || true
  log "[$f] wdio exit $RC"
  [ "$RC" -eq 0 ] || FAILED+=("$f")
done

if [ ${#FAILED[@]} -eq 0 ]; then
  log "DRIVE OK ($*) — 증거: $OUT_DIR"
  exit 0
fi
log "DRIVE FAIL: ${FAILED[*]} — 증거·로그: $OUT_DIR (실패 시 FAIL-*.png)"
exit 1
