---
name: verify-livemetro
description: LiveMetro(React Native Expo) iOS 앱을 시뮬레이터에서 실제로 띄워 사용자처럼 조작하고 스크린샷·접근성 트리로 증명하는 프로젝트 검증 스킬. 표면=iOS 시뮬레이터(iPhone 16 Pro, iOS 18.5) Debug dev client + Metro, 구동=WDIO+Appium(XCUITest, e2e/ 하네스 재사용), 폴백=xcrun simctl 스크린샷. UI 동작 증명(화면이 뜨는지·탭 이동·렌더 회귀)이 필요할 때 사용. tsc·lint·jest 게이트는 verification-loop 담당.
---

# verify-livemetro

LiveMetro 앱을 **실제 iOS 시뮬레이터**에서 띄우고, 기존 `e2e/` WDIO 하네스로 화면을 조작해 증거를 남긴다.
순서는 항상 **Build(최초 1회) → Launch → Doctor → Drive → Cleanup**. 기능별 조작법은 [features/README.md](features/README.md).

모든 명령은 저장소 루트에서, **샌드박스 밖**(Claude Code 는 `dangerouslyDisableSandbox: true`)으로 실행한다.
`xcrun simctl`·`xcodebuild`·`lsof`(남의 포트 확인)·Metro/Appium 포트 바인딩이 샌드박스에서 막힌다.

## 0. 전제와 안전 규칙

- 대상 시뮬레이터: `VERIFY_SIM_UDID`(기본 `5FB03952-6CD5-43F7-8EDB-D73319E39039`, iPhone 16 Pro, **런타임 iOS 18.5**). 다른 기기를 부팅·삭제·초기화하지 않는다.
- **이 시뮬레이터에는 실사용자 로그인 세션이 남아 있다**(앱 데이터 컨테이너 유지). 로그아웃·앱 삭제(`simctl uninstall`/`erase`)는 세션을 파괴하므로 하지 않는다.
- 운영 Firebase 쓰기 금지: 둘러보기(익명 가입)·회원가입·즐겨찾기 추가/삭제·제보 작성·설정 토글·**역 상세 진입**(방문마다 commuteLogs 기록)은 drive 에서 하지 않는다. 각 기능 파일의 Gotchas 참고.
- 서울 열린데이터 API 쿼터(일 1,000회, `.claude/rules/seoul-api-limits.md`): 홈이 30초마다 도착정보를 폴링한다. 앱을 띄워 둔 채 방치하지 말고 증명이 끝나면 바로 Cleanup. drive 반복 루프 금지(`specFileRetries: 0`).
- **동시 사용 금지**: 다른 세션의 Appium 이 같은 시뮬레이터를 부팅·구동할 수 있다(2026-12-06 실측: 메인 체크아웃 Appium 이 이 UDID 에 WDA 를 띄움). launch·doctor 는 이 UDID 를 대상으로 한 남의 WDA xcodebuild 가 보이면 거부/FAIL 한다. 그 프로세스는 죽이지 말고 끝나길 기다린다.
- 포트: Metro 는 8081~8090 중 빈 포트, Appium 은 4723(사용 중이면 4724~4730). **남의 프로세스는 죽이지 않는다**(2026-12-06 실측: 메인 체크아웃의 다른 Appium 이 4723 을 쓰고 있었다).
- 증거 기본 경로 `e2e/screenshots/verify/`(gitignored). `VERIFY_OUT=<경로>`로 바꾼다. 증거에는 실사용자 이름·이메일·출퇴근 경로가 찍힌다 — 커밋·외부 공유 금지.

## 1. Build (최초 1회, 또는 네이티브 의존성 변경 시)

```bash
GOOGLE_SERVICES_INFO_PLIST=/Users/younghwankang/Work/LiveMetro/GoogleService-Info.plist \
  .claude/skills/verify-livemetro/scripts/build-ios.sh
# → [verify] BUILD OK: <repo>/ios/build/Build/Products/Debug-iphonesimulator/LiveMetro.app
```

- `ios/` 가 없으면 `expo prebuild --platform ios --clean`(pod install 포함) 후 `xcodebuild` Debug(iphonesimulator)로 `ios/build` 에 빌드한다. 로그: `e2e/logs/verify/xcodebuild.log`.
- `GoogleService-Info.plist` 는 gitignored 라 새 worktree 엔 없다. 없으면 prebuild 가 `Path to GoogleService-Info.plist is not defined` 로 실패한다 → 기존 파일 경로를 env 로 **가리키기만** 한다(복사·커밋 금지). 가짜 plist 는 쓰지 않는다(App Check·네이티브 Firebase 가 망가진 앱을 증명하게 된다).
- `expo run:ios` 는 쓰지 않는다: 에이전트 셸에서 `osascript 'id of app "Simulator"'` 가 실패해 `CommandError: Can't determine id of Simulator app` 로 끝난다.
- prebuild 가 중간에 실패해 반쯤 만들어진 `ios/` 가 남으면 다음 실행이 그 위에 빌드한다 → `rm -rf ios` 후 다시.
- 실측(2026-12-06): 클린(ios/ 없음) 빌드 약 3.5분(pod install 22초 포함), ios/ 가 있으면 증분 약 1분.

## 2. Launch

```bash
.claude/skills/verify-livemetro/scripts/launch-ios.sh
# [verify] Metro ready (http://127.0.0.1:8081/status)
# [verify] openurl livemetro://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081
# [verify] iOS Bundled 11854ms index.js (4248 modules)
# [verify] LAUNCH OK — 스크린샷 e2e/screenshots/verify/launch.png
```

하는 일: 시뮬레이터 부팅(이미 Booted 면 재사용, 우리가 부팅했을 때만 기록) → `simctl install` → `EXPO_NO_METRO_LAZY=1 expo start --dev-client --port <빈 포트>` 를 자기 프로세스 그룹으로 기동(PID·포트를 `e2e/logs/verify/state.env` 에 기록) → `/status` 가 `packager-status:running` 일 때까지 대기 → dev client 딥링크로 Metro 연결 → Metro 로그에 `iOS Bundled` 가 찍히면 준비 완료.

- 준비 완료 = **번들 로드**. 첫 렌더까지 몇 초 더 걸린다(launch.png 는 스플래시일 수 있다). 화면 준비는 drive 스펙이 화면 마커로 기다린다.
- 포트 지정: `VERIFY_METRO_PORT=8085 scripts/launch-ios.sh`(미실측 — 기본 자동 선택만 실행 확인). 이미 이 스킬의 Metro 가 살아 있으면 거부한다 → Cleanup 먼저.
- Metro 로그: `e2e/logs/verify/metro.log`.

## 3. Doctor (읽기 전용 — 무엇이든 이상하면 먼저)

```bash
.claude/skills/verify-livemetro/scripts/doctor.sh   # exit 0 = HEALTHY, 1 = UNHEALTHY
```

정상 출력(실측):
```
INFO  node v24.12.0 (.nvmrc=22.23.4 아님 — v24.12.0 에서 동작 실측. 이상하면 버전부터 의심)
OK    앱 빌드 존재: .../ios/build/Build/Products/Debug-iphonesimulator/LiveMetro.app
OK    시뮬레이터 5FB03952-... Booted (iOS 18.5)
OK    앱 설치됨: com.livemetro.app
OK    앱 프로세스 실행 중 (pid 25548)
OK    Metro PID 25392 는 우리 프로세스 (expo start, 포트 8081)
OK    Metro 응답 http://127.0.0.1:8081/status
OK    JS 번들 제공됨: iOS Bundled 11854ms index.js (4248 modules)
DOCTOR: HEALTHY
```
앱만 죽은 경우: `FAIL  앱 프로세스 미실행` → `cleanup.sh` 후 `launch-ios.sh`. 아무것도 안 띄운 경우: 시뮬레이터 Shutdown·Metro 상태 파일 없음으로 FAIL.

## 4. Drive

```bash
.claude/skills/verify-livemetro/scripts/drive.sh home tabs     # 기능 여러 개 = 기능마다 wdio 1회씩
.claude/skills/verify-livemetro/scripts/drive.sh screenshot now  # 폴백: simctl 로 현재 화면만 캡처
```

- 기능 이름 = `scripts/specs/<feature>.spec.ts` = [features/](features/README.md) 의 파일. 지금 구동 가능한 것: `home`, `tabs`.
- drive.sh 는 먼저 doctor 를 돌려 UNHEALTHY 면 조작하지 않는다. 그다음 `npx wdio run scripts/wdio.verify.conf.ts --spec <절대경로>` 를 기능마다 실행한다. wdio 의 appium 서비스가 Appium 을 띄우고 끝나면 내린다.
- `wdio.verify.conf.ts` = `e2e/config/wdio.shared.conf.ts` 확장: `appium:udid`, `platformVersion`=simctl 에서 읽은 런타임, `autoLaunch:false`(Launch 가 띄운 dev client 에 붙는다), `noReset:true`, `specFileRetries:0`.
- 셀렉터: testID → iOS accessibility id(`~home-screen`). 하단 탭은 `-ios predicate string:label BEGINSWITH "설정, tab,"` (`support.ts` 의 `tapTab`). 기존 `e2e/page-objects`(home·favorites·base)를 그대로 import 한다.
- 출력 예(실측): `✓ home-render …`, `✓ tab-favorites …` … `[verify] DRIVE OK (tabs)`. 실패하면 exit 1 + `FAIL-<spec>-<test>.png`.
- 첫 drive 는 WebDriverAgent 빌드 때문에 1~2분 더 걸린다.

## 5. Evidence

`VERIFY_OUT`(기본 `e2e/screenshots/verify/`)에 남는 것:

| 파일 | 내용 |
|---|---|
| `launch.png` | Launch 직후 화면 |
| `doctor-before-drive.txt` | drive 직전 doctor 출력 |
| `<feature>-<step>.png` / `.xml` | 각 단계 스크린샷 + XCUITest 페이지 소스(접근성 트리 — 셀렉터·라벨 확인용) |
| `wdio-<feature>-<시각>.log` | wdio 전체 로그(통과/실패 단언) |
| `appium/wdio-appium.log` | Appium·WDA 로그(세션 실패 원인) |
| `FAIL-*.png` | 실패 시점 화면 |

증거 기준: 사용자 경로(탭·버튼 누르기)로만 조작한다. 내부 setter·테스트 전용 엔드포인트 금지. 행동 전·후 화면을 모두 남긴다(예: tabs 는 탭마다 1장). 서버 쓰기가 생기는 여정은 증명 대상에서 뺀다(기능 파일 Gotchas).

## 6. Cleanup

```bash
.claude/skills/verify-livemetro/scripts/cleanup.sh            # Metro 그룹 종료 + 앱 종료 + (우리가 부팅했으면) 시뮬레이터 shutdown
VERIFY_KEEP_SIM=1 .claude/skills/verify-livemetro/scripts/cleanup.sh   # 시뮬레이터는 켜 둔다 (미실측)
```
- `state.env` 에 기록된 PID 만, 그것도 명령줄이 `expo … start` 일 때만 프로세스 그룹째 종료한다. 이름으로 kill 하지 않는다.
- 증거 디렉터리는 지우지 않는다. 실패한 시도 뒤에도 매번 Cleanup 을 돌려 포트·프로세스를 남기지 않는다.

## 7. Helpers

| 스크립트 | 호출 |
|---|---|
| `scripts/build-ios.sh` | `GOOGLE_SERVICES_INFO_PLIST=<abs> scripts/build-ios.sh` |
| `scripts/launch-ios.sh` | `[VERIFY_METRO_PORT=8085] scripts/launch-ios.sh` |
| `scripts/doctor.sh` | `scripts/doctor.sh` |
| `scripts/drive.sh` | `scripts/drive.sh <feature>...` / `scripts/drive.sh screenshot <name>` |
| `scripts/cleanup.sh` | `[VERIFY_KEEP_SIM=1] scripts/cleanup.sh` |
| `scripts/_env.sh` | 공용 설정(source 전용). env: `VERIFY_SIM_UDID`, `VERIFY_OUT`, `VERIFY_STATE_DIR`, `VERIFY_METRO_PORT`, `VERIFY_APPIUM_PORT`, `VERIFY_SIM_RUNTIME`, `VERIFY_NODE_BIN` |
| `scripts/wdio.verify.conf.ts`, `scripts/specs/*.spec.ts`, `scripts/specs/support.ts` | drive 가 쓰는 WDIO 설정·여정·공용 헬퍼(`capture`, `tapTab`, `requireSignedInMain`) |

## 8. 함정 (실측)

- `appium:platformVersion` 이 시뮬레이터 런타임과 다르면 WDA 가 그 버전을 배포 타깃으로 빌드해 `xcodebuild failed with code 70`(`iOS Simulator 18.5 doesn't match … 26.5 deployment target`). drive.sh 가 simctl 에서 런타임을 읽어 넘긴다.
- `--spec` 상대경로는 wdio 가 설정 파일 폴더 기준으로 재해석해 0건 실행된다 → drive.sh 가 절대경로를 넘긴다.
- 여러 spec 을 한 wdio 실행에 넣으면 앞 세션의 WDA 가 뒤 세션 도중 종료돼 `ECONNREFUSED 127.0.0.1:8100` → drive.sh 는 기능마다 wdio 를 따로 돌린다.
- iOS 탭 버튼 라벨은 `"즐겨찾기, tab, 2 of 5"` 형식이라 `e2e/page-objects/components/bottom-tab.component.ts`(라벨 정확 일치)는 iOS 에서 0건이고, `"제보"` 는 홈 빠른 실행 버튼에 잘못 매칭돼 거짓 통과한다.
- 시뮬레이터 부팅 직후 첫 drive 에서 WDA 러너가 전면에 올라와 LiveMetro 가 백그라운드로 밀린다(스크린샷이 iOS 홈 화면) → `support.ts` 의 `requireSignedInMain` 이 `mobile: activateApp` 으로 실행 중인 앱을 전면 복귀시킨다(재실행 아님).
- dev client 를 bundleId 로 새로 띄우면(Appium 기본) Metro 에 안 붙은 dev launcher 가 뜬다 → `autoLaunch:false` + Launch 의 딥링크.
- 화면 좌하단 톱니 버튼은 Expo dev menu FAB, 하단 `Location error` 토스트는 시뮬레이터에 위치가 없어서다 — 둘 다 정상.
- Android: 이 스킬은 iOS 만 실측했다. Android 실기기·에뮬레이터 경로는 `npm run e2e:android`(`e2e/config/wdio.android.conf.ts`) 가 있으나 **미검증**.
