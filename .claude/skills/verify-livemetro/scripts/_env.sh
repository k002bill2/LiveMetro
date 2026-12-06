#!/usr/bin/env bash
# verify-livemetro 공용 설정. 다른 헬퍼가 source 한다 (직접 실행하지 않는다).
# 모든 값은 환경변수로 덮어쓸 수 있다.

SKILL_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_ROOT="$(git -C "$SKILL_DIR" rev-parse --show-toplevel)"

# .nvmrc 버전의 nvm 설치본이 있으면 PATH 앞에 붙인다. 없으면 PATH 의 node 를 그대로 쓴다
# (2026-12-06 실측: 22.23.4 미설치, v24.12.0 으로 Metro·wdio 동작). 에이전트 셸의 $HOME 은
# 실제 사용자 홈이 아닐 수 있어(Orca 프로필 등) nvm 루트는 절대경로가 기본값이다.
NVMRC_VERSION="$(tr -d ' \n' <"$REPO_ROOT/.nvmrc" 2>/dev/null)"
VERIFY_NODE_BIN="${VERIFY_NODE_BIN:-/Users/younghwankang/.nvm/versions/node/v$NVMRC_VERSION/bin}"
if [ -x "$VERIFY_NODE_BIN/node" ]; then
  export PATH="$VERIFY_NODE_BIN:$PATH"
fi

UDID="${VERIFY_SIM_UDID:-5FB03952-6CD5-43F7-8EDB-D73319E39039}"   # iPhone 16 Pro (런타임 iOS 18.5 — simctl 실측)
BUNDLE_ID="com.livemetro.app"
APP_SCHEME="livemetro"
APP_PATH="$REPO_ROOT/ios/build/Build/Products/Debug-iphonesimulator/LiveMetro.app"

# 런타임 상태(PID·포트·Metro 로그) — gitignored(e2e/logs/). cleanup 이 지운다.
STATE_DIR="${VERIFY_STATE_DIR:-$REPO_ROOT/e2e/logs/verify}"
STATE_FILE="$STATE_DIR/state.env"
METRO_LOG="$STATE_DIR/metro.log"
# 증거(스크린샷·wdio 로그·페이지 소스) — gitignored(e2e/screenshots/). cleanup 이 지우지 않는다.
OUT_DIR="${VERIFY_OUT:-$REPO_ROOT/e2e/screenshots/verify}"

# ---- Android (실기기) ----
# 모든 adb 는 시리얼을 고정한다(다른 기기·에뮬레이터를 건드리지 않는다).
ANDROID_SERIAL_ID="${VERIFY_ANDROID_SERIAL:-R3CMC08YHMX}"   # Galaxy Note10 SM-N971N (테스트 기기)
APP_ACTIVITY=".MainActivity"
APK_PATH="$REPO_ROOT/android/app/build/outputs/apk/debug/app-debug.apk"
# RN 0.83 Gradle 은 JDK 17 이 필요하다(시스템 기본 java_home 은 11 — 2026-12-06 실측).
VERIFY_JAVA_HOME="${VERIFY_JAVA_HOME:-/opt/homebrew/opt/openjdk@17}"
VERIFY_ANDROID_HOME="${VERIFY_ANDROID_HOME:-${ANDROID_HOME:-/Users/younghwankang/Library/Android/sdk}}"
adb_s() { adb -s "$ANDROID_SERIAL_ID" "$@"; }
# iOS 와 상태 파일을 나눈다 — iOS cleanup 이 Android 상태를 읽고 simctl 을 부르거나 그 반대가 되지 않게.
ANDROID_STATE_FILE="$STATE_DIR/state-android.env"
ANDROID_METRO_LOG="$STATE_DIR/metro-android.log"
# uiautomator2 기본 systemPort 8200 은 이 호스트에서 docker 가 쓴다(2026-12-06 실측) → 8201~8299 중 빈 포트.
# 이 기기로 향하는 남의 uiautomator2 세션 = 이 시리얼의 adb forward 중 기기 tcp:6790(UiA2 서버)을 가리키는 것.
foreign_uia2_forwards() { { adb_s forward --list 2>/dev/null | grep -F "$ANDROID_SERIAL_ID" | grep -F "tcp:6790"; } || true; }
android_keyguard_showing() { adb_s shell dumpsys window 2>/dev/null | grep -q "isKeyguardShowing=true"; }
android_awake() { adb_s shell dumpsys power 2>/dev/null | grep -q "mWakefulness=Awake"; }
android_app_pid() { adb_s shell pidof "$BUNDLE_ID" 2>/dev/null | tr -d '\r' || true; }
android_focus() { adb_s shell dumpsys window 2>/dev/null | grep -m1 "mCurrentFocus" | tr -d '\r' || true; }
android_version() { adb_s shell dumpsys package "$BUNDLE_ID" 2>/dev/null | grep -m1 "versionName=" | sed 's/.*versionName=//' | tr -d '\r' || true; }
android_debuggable() { adb_s shell dumpsys package "$BUNDLE_ID" 2>/dev/null | grep -m1 "pkgFlags=" | grep -q DEBUGGABLE; }
load_android_state() {
  if [ -f "$ANDROID_STATE_FILE" ]; then
    # shellcheck disable=SC1090
    . "$ANDROID_STATE_FILE"
  fi
}

log() { printf '[verify] %s\n' "$*"; }
die() { printf '[verify] ERROR: %s\n' "$*" >&2; exit 1; }

port_in_use() { lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1; }

first_free_port() {
  local p
  for p in $(seq "$1" "$2"); do
    if ! port_in_use "$p"; then echo "$p"; return 0; fi
  done
  return 1
}

sim_state() {
  xcrun simctl list devices | grep -F "($UDID)" | sed -E 's/.*\((Booted|Shutdown|Shutting Down|Booting)\).*/\1/' | head -1
}

# 시뮬레이터 런타임 버전(예: 18.5). 'appium:platformVersion' 이 틀리면 WDA 가 그 버전을 배포 타깃으로
# 빌드해 xcodebuild code 70("doesn't match ... deployment target")으로 실패한다.
sim_runtime() {
  xcrun simctl list devices | awk -v id="($UDID)" '/^-- iOS /{v=$3} index($0,id){print v; exit}'
}

# 이 시뮬레이터를 다른 Appium 세션이 구동 중인지: 호스트의 WDA xcodebuild 가 이 UDID 를 대상으로 돌고 있으면 그 PID.
# drive.sh 는 doctor 를 Appium 기동 전에 부르므로, 이 시점에 보이는 것은 남의 것(또는 우리 잔재)이다.
foreign_driver_pids() {
  { ps -axo pid=,command= | grep -F "$UDID" | grep -E "xcodebuild .*WebDriverAgent" | grep -v grep | awk '{print $1}' | tr '\n' ' '; } || true
}

load_state() {
  if [ -f "$STATE_FILE" ]; then
    # shellcheck disable=SC1090
    . "$STATE_FILE"
  fi
}
