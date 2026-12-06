#!/usr/bin/env bash
# 시뮬레이터 부팅 → 앱 설치 → Metro(dev server) 기동 → dev client 를 Metro 에 연결해 JS 번들 로드까지.
#   사용: scripts/launch-ios.sh            (Metro 포트 자동: 8081~8090 중 빈 포트)
#         VERIFY_METRO_PORT=8085 scripts/launch-ios.sh
# 준비 완료 = Metro 로그에 "iOS Bundled" + 앱 프로세스 실행 중. 마지막에 launch.png 를 남긴다.
set -euo pipefail
. "$(dirname "${BASH_SOURCE[0]}")/_env.sh"
cd "$REPO_ROOT"
mkdir -p "$STATE_DIR" "$OUT_DIR"
load_state

[ -d "$APP_PATH" ] || die "앱 빌드가 없다: $APP_PATH → 먼저 scripts/build-ios.sh"

if [ -n "${METRO_PID:-}" ] && kill -0 "$METRO_PID" 2>/dev/null; then
  die "이 스킬이 띄운 Metro(PID $METRO_PID, 포트 ${METRO_PORT:-?})가 아직 살아 있다 → scripts/cleanup.sh 후 다시"
fi

FOREIGN="$(foreign_driver_pids)"
[ -z "$FOREIGN" ] || die "다른 Appium/WDA(xcodebuild pid $FOREIGN)가 시뮬레이터 $UDID 를 구동 중 — 공유 인스턴스를 동시에 조작하지 않는다. 끝난 뒤 다시"

# 1) 시뮬레이터 부팅 (이미 Booted 면 손대지 않고, 우리가 부팅한 경우만 기록해 cleanup 이 끈다)
BOOTED_BY_VERIFY=0
case "$(sim_state)" in
  Booted) log "시뮬레이터 $UDID 이미 Booted — 재사용(cleanup 이 끄지 않음)";;
  "") die "시뮬레이터 $UDID 가 없다 (xcrun simctl list devices 확인)";;
  *) log "시뮬레이터 부팅: $UDID"; xcrun simctl boot "$UDID"; BOOTED_BY_VERIFY=1;;
esac
xcrun simctl bootstatus "$UDID" -b >/dev/null

# 2) 설치 (매번 덮어쓰기 — 데이터 컨테이너는 유지된다)
log "앱 설치: $APP_PATH"
xcrun simctl install "$UDID" "$APP_PATH"

# 3) Metro — 남의 프로세스는 건드리지 않고 빈 포트를 쓴다
PORT="${VERIFY_METRO_PORT:-$(first_free_port 8081 8090 || true)}"
[ -n "$PORT" ] || die "8081~8090 이 전부 사용 중"
port_in_use "$PORT" && die "포트 $PORT 사용 중 — 다른 VERIFY_METRO_PORT 를 지정"
log "Metro 기동: 포트 $PORT, 로그 $METRO_LOG"
: >"$METRO_LOG"
set -m   # 백그라운드 작업이 자기 프로세스 그룹을 갖게 해 cleanup 이 그룹째 종료할 수 있게 한다
EXPO_NO_METRO_LAZY=1 CI=1 "$REPO_ROOT/node_modules/.bin/expo" start --dev-client --port "$PORT" >>"$METRO_LOG" 2>&1 &
METRO_PID=$!
set +m
cat >"$STATE_FILE" <<EOF
METRO_PID=$METRO_PID
METRO_PORT=$PORT
BOOTED_BY_VERIFY=$BOOTED_BY_VERIFY
VERIFY_UDID=$UDID
EOF

for _ in $(seq 1 120); do
  if curl -s "http://127.0.0.1:$PORT/status" 2>/dev/null | grep -q 'packager-status:running'; then break; fi
  kill -0 "$METRO_PID" 2>/dev/null || { tail -30 "$METRO_LOG" >&2; die "Metro 가 기동 중 종료됨"; }
  sleep 1
done
curl -s "http://127.0.0.1:$PORT/status" | grep -q 'packager-status:running' || die "Metro 120초 내 미응답"
log "Metro ready (http://127.0.0.1:$PORT/status)"

# 4) dev client 를 이 Metro 에 연결 — 딥링크 livemetro://expo-development-client/?url=<인코딩된 Metro URL>
xcrun simctl terminate "$UDID" "$BUNDLE_ID" >/dev/null 2>&1 || true
URL="$APP_SCHEME://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A$PORT"
log "openurl $URL"
xcrun simctl openurl "$UDID" "$URL"

# 5) 번들 로드 대기 (콜드 번들은 수 분 걸릴 수 있다)
for _ in $(seq 1 300); do
  grep -q 'iOS Bundled' "$METRO_LOG" && break
  sleep 1
done
grep -q 'iOS Bundled' "$METRO_LOG" || { tail -30 "$METRO_LOG" >&2; die "300초 내 'iOS Bundled' 없음 — 앱이 Metro 에 붙지 않았다"; }
log "$(grep 'iOS Bundled' "$METRO_LOG" | tail -1)"
xcrun simctl io "$UDID" screenshot "$OUT_DIR/launch.png" >/dev/null 2>&1
log "LAUNCH OK — 스크린샷 $OUT_DIR/launch.png (번들 직후라 스플래시일 수 있다). 다음: scripts/doctor.sh"
