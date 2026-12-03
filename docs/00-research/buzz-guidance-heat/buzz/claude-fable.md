# A — 길안내 세션 발열·배터리 원인 진단 (Claude-Fable)

작성: 2026-12-03. 기준: worktree `buzz-guidance-heat`(HEAD `acb595f8`), RN 0.83.10 · Expo 55.0.31 · expo-location 55.1.14 · expo-keep-awake 55.0.8 (`node_modules/*/package.json`).
§0 해석에 이견 없음. 코드·네이티브 소스 정적 분석이며 **실측은 하지 않았다.** 효과 크기는 모두 추정이다.

## 1. 결론

1. 포그라운드 발열의 1순위는 **여정 내내 걸리는 keep-awake**다. 2순위는 브리프에 없던 원인으로, **1초 주기 JS 타이머가 RN의 `CADisplayLink`를 계속 깨워 두는 것**이다. 1Hz 전체 리렌더는 3순위다.
2. 잠금·백그라운드의 1순위는 **멈추지 않는 위치 세션이 프로세스를 최대 3시간 살려 두는 구조** 자체다. 그 위에서 1Hz 틱·전체 리렌더(2순위)와 대기 스텝의 30초 폴링(3순위)이 계속 돈다. 이는 버그가 아니라 설계 의도다(`guidanceBackgroundLocationTask.ts:6-15`).
3. 꼬리 위험이 가장 크다: 탑승 확정이 안 되면(주머니 속, 감지 실패) 대기 스텝에 머문 채 **화면 켜짐 + 30초 폴링 + 위치 세션이 TTL 3시간까지** 이어진다.

### 원인 순위

| 순위 | 상태 | 원인 | 근거 수준 | 효과 크기(추정) |
|---|---|---|---|---|
| F-1 | 화면 켜짐 | keep-awake가 `isAtEnd` 전까지 상시 | 코드 사실 | 큼 |
| F-2 | 화면 켜짐 | ≤1초 타이머 → `CADisplayLink` 상시 구동 | RN 소스 사실, 전력 영향 추정 | 중간~큼 |
| F-3 | 화면 켜짐 | 1Hz 화면 전체 리렌더 + memo 무력화 3곳 | 코드 사실 | 중간 |
| B-1 | 잠금 | 위치 세션 상시 + 프로세스 생존(최대 3h) | 코드 사실, 하드웨어 전력 추정 | 큼 |
| B-2 | 잠금 | 1Hz 틱·전체 리렌더 지속 | 코드 사실, 런타임 확인 필요 | 중간 |
| B-3 | 잠금·켜짐 | 대기 스텝 30초 폴링 + Firestore 리스너 유지 | 코드 사실, 무선 전력 추정 | 중간(대기 스텝 한정), 꼬리 큼 |

## 2. 가설 판정

| 가설 | 판정 | 요지 |
|---|---|---|
| H1 | **맞음** (런타임 확인 필요) | 포커스는 잠금으로 안 바뀌고, 설계가 이를 의도한다. 단 30초 폴링은 대기 스텝에서만 돈다. |
| H2 | **부분 맞음** | keep-awake는 맞다. "리렌더가 고주사율을 유지"는 메커니즘이 다르다: 리렌더가 아니라 타이머가 display link를 깨워 둔다. 실제 패널 주사율 영향은 추정. |
| H3 | **추정** | "세션이 절대 멈추지 않는다"는 사실. "GNSS를 계속 탐색한다"는 근거가 없다. 요청 정확도는 100m급이다. |
| H4 | **추정** | 폴링이 백그라운드·유휴 예외로 계속되는 것은 사실. 약전계 모뎀 전력은 실측이 없다. 범위는 대기 스텝으로 한정된다. |

## 3. 근거

### F-1 keep-awake (H2 앞부분)
- `RouteGuidanceScreen.tsx:246-257`: 조건이 `isFocused && isGuidanceActive && !isAtEnd`다. 탑승 대기·승차·환승 전 구간에서 자동 잠금이 꺼진다.
- 사용자가 전원 버튼으로 직접 잠그지 않으면 승차 중 30~60분 동안 화면이 켜져 있다. 주머니·가방에 넣으면 방열이 막혀 체감 발열이 커진다(추정).
- 알림은 OS 로컬 알림으로 절대 시각에 예약된다(`:854-862` `scheduleAlightAlert({arrivalAtMs})`, `:821-831`). 화면이 꺼져도 알림은 간다. keep-awake는 알림의 전제 조건이 아니다.

### F-2 ≤1초 타이머가 display link를 상시 구동 (브리프에 없던 원인)
- `node_modules/react-native/React/CoreModules/RCTTiming.mm:21`: `kMinimumSleepInterval = 1`.
- 같은 파일 `:311-314`: 포그라운드에서 display link를 멈추고 `NSTimer`로 전환하는 조건은 **다음 타이머까지 1초 "초과"**일 때뿐이다.
- `useGuidanceProgress.ts:82`의 1000ms 반복 타이머는 재예약 직후 남은 시간이 항상 1초 이하다. 따라서 `_paused`가 `YES`로 가지 않고, `RCTDisplayLink`가 매 프레임 콜백을 낸다(`React/Base/RCTDisplayLink.m:118-162`).
- New Architecture에서도 같은 경로다: `ReactCommon/react/runtime/platform/ios/ReactCommon/RCTInstance.mm:465` `registerModuleForFrameUpdates:timing`.
- `ios/LiveMetro/Info.plist:5`에 `CADisableMinimumFrameDurationOnPhone=true`가 있다. Apple 문서상 이 키는 60Hz 초과 주사율을 연다. `RCTDisplayLink`는 `preferredFrameRateRange`를 지정하지 않으므로 실제 콜백 빈도(60Hz인지 120Hz인지)는 **확인 필요**다.
- 결과: 화면 내용이 정지해 있어도 메인 스레드가 초당 수십~백여 회 깨고, 매번 JS 스레드로 디스패치가 간다. ProMotion이 10Hz까지 내려갈 기회를 막는지는 **추정**이다. Apple 문서는 "Core Animation이 앱의 힌트를 중재해 주사율을 정하고, 높은 주사율은 전력 소모가 크다"고만 말한다.
- 중요한 함의: **주기를 1000ms로 유지한 채 리렌더만 국소화하면 이 비용은 남는다.** 주기가 1초를 넘어야 sleep 경로를 탄다.
- 백그라운드에서는 해당 없음: `RCTTiming.mm:181-189`가 display link를 끄고 `NSTimer`로 바꾼다(`:300-303`).

### F-3 1Hz 화면 전체 리렌더
- `useGuidanceProgress.ts:76,82`: `nowMs`가 훅 state고 화면 최상위에서 소비된다 → 매초 `RouteGuidanceScreen` 전체가 렌더된다.
- memo가 매초 깨지는 곳:
  - `GuidanceHeader`: `etaMs = nowMs + remainingSeconds*1000`(`useGuidanceProgress.ts:136`)이 매초 바뀐다. 표시는 `HH:MM`·분 단위인데 props는 ms 단위다(`GuidanceHeader.tsx:34-37,48-50`).
  - `DestinationFilterSheet`: `options`가 렌더마다 새 배열이다(`RouteGuidanceScreen.tsx:1031`, 메모 없음). 닫혀 있어도 매초 재렌더된다.
  - `TrainSelectSheet`: `trainSelectEntries`가 `nowMs` 의존이라 닫힌 상태에서도 매초 새 `[]`를 만든다(`:889-890,916`).
  - `FlatList`: `listHeader`가 렌더마다 새 엘리먼트다(`:965-1001`, `:1009`).
  - `GuidanceNowCard`: 승차 중 초 단위 카운트다운(`GuidanceNowCard.tsx` `RideBody`의 `formatMinSec(secToNextStop)`), 대기 중 `liveWaitText` 초 단위(`RouteGuidanceScreen.tsx:135-142,377-383`). 이건 의도된 표시지만 네이티브 텍스트 커밋이 매초 발생한다.
- #493·#494는 폴링 경로의 setState를 줄였을 뿐 이 틱에는 영향이 없다. 증상이 남은 것과 맞는다.

### B-1 위치 세션 (H3)
- `guidanceBackgroundLocationTask.ts:132-147` + iOS 구현 `node_modules/expo-location/ios/TaskConsumers/EXLocationTaskConsumer.m:66-80`:
  - `desiredAccuracy = kCLLocationAccuracyHundredMeters`(Balanced, `EXLocation.m:33`), `distanceFilter = 200`, `pausesLocationUpdatesAutomatically = NO`.
  - `startUpdatingLocation`과 `startMonitoringSignificantLocationChanges`를 **둘 다** 건다(`:78-79`).
  - **`timeInterval`은 iOS에서 쓰이지 않는다**(Android 전용). `deferredUpdates*`는 CoreLocation 지연 API가 아니라 expo 내부의 JS 태스크 호출 배칭이다(`:124-162`). 위치 하드웨어 동작은 줄이지 않는다.
- 이 위치의 유일한 용도는 프로세스 생존이다. 좌표는 진단 스냅샷으로만 저장되고 읽는 곳이 없다(`GUIDANCE_BACKGROUND_LOCATION_STORAGE_KEY` 참조는 정의·쓰기 2곳뿐).
- Apple 문서: `pausesLocationUpdatesAutomatically=true`면 "위치가 바뀔 가능성이 낮을 때 업데이트를 멈추고 해당 하드웨어 전원을 내린다". `false`면 그 절전이 없다. 또 "필요 이상 정확도는 추가 하드웨어를 켠다"(Energy Efficiency Guide).
- 판정 근거: 100m 정확도에서 지하 무(無)fix 시 GNSS를 계속 돌리는지는 공식 문서에 없다. 그래서 H3는 추정이다. 확실한 것은 "세션이 종료(`isAtEnd`·TTL 3h, `guidanceSessionStore.ts:29`)까지 끊기지 않는다"뿐이다.
- 부수 발견(정확성): 백그라운드에서 expo는 "60초 경과 **그리고** 누적 200m 이동"일 때만 태스크를 호출한다(`EXLocationTaskConsumer.m:161`). 지하에서 fix가 없으면 `guidanceBackgroundLocationTask.ts:66-71` 주석의 "~60초마다 TTL 점검"은 iOS에서 보장되지 않는다. 프로세스가 살아 있어 `useGuidanceBackgroundLocationSync.ts:58-60`의 `setTimeout`이 대신 막는다.

### B-2 잠금 중 1Hz 틱 (H1)
- 틱 게이트는 `isFocused && steps.length > 0`뿐이다(`RouteGuidanceScreen.tsx:232`, `useGuidanceProgress.ts:79-84`). AppState를 보지 않는다.
- 설계 의도가 주석에 명시돼 있다: "Locking does not change React Navigation focus … the 1 Hz countdown tick, the 30 s realtime poll … all continue"(`guidanceBackgroundLocationTask.ts:10-13`).
- 잠금 중 매초: 타이머 발화 → 화면 전체 렌더 → Fabric 커밋 → 보이지 않는 뷰의 메인 스레드 마운트. 보는 사람이 없는 초 단위 카운트다운을 위해 CPU가 초당 1회 깬다.
- 이 틱이 잠금 중 실제로 하는 일은 스텝 경계 전이뿐이다. 경계 시각은 anchor에서 결정적으로 계산되므로 1Hz가 필요 없다.
- 확인 필요: 잠금 상태에서 JS 타이머가 실제로 초당 1회 도는지(프로세스 비일시정지 여부)는 실기기 로그로만 확정된다.

### B-3 대기 스텝 폴링 (H4)
- `RouteGuidanceScreen.tsx:312-321`: `enabled: isFocused && isWaitingStep`, `pollInBackground: isGuidanceActive`.
- `arrivalService.ts:264-269,858-864`: keep-alive 구독은 백그라운드 일시정지에서 제외된다. `:795-797`: 유휴(10분 무조작) 자동정지에서도 제외된다. `:800,813`: 서버 모드면 Firestore `onSnapshot` 리스너가 잠금 중에도 붙어 있다.
- 승차(ride) 스텝에서는 구독이 꺼진다. 따라서 H4의 영향 구간은 승강장 대기뿐이다(정상 흐름이면 몇 분).
- 꼬리 위험: board/transfer는 사용자 확정 또는 soft-confirm 전까지 진행하지 않는다(`useGuidanceProgress.ts:7-9`). 확정이 누락되면 폴링이 TTL까지 최대 360회 이어지고, F-1 keep-awake도 같이 유지된다.

### 영향이 작다고 본 것
- 스택 아래 화면의 타이머: `HomeFavoriteRow.tsx:70-74`(1Hz)는 `isFocused` 게이트, `useDelayDetection.ts:249-256`·`useCommuteDelayAlerts.ts:66-70`은 AppState 게이트다. `HomeScreen.tsx:176-182`(60초), `themeContext.tsx:268`(60초), `performanceMonitoringService.ts:339`(30초)는 무게이트지만 저빈도다.
- 위치 태스크의 AsyncStorage 쓰기(`guidanceBackgroundLocationTask.ts:94`): 200m 이동마다 1회 수준이다.

## 4. 사실 / 추정 / 확인 필요

- **사실(코드·소스)**: keep-awake 조건, 1Hz 틱이 AppState 무게이트, RCTTiming의 1초 초과 조건, memo 무력화 3곳, 위치 옵션의 iOS 매핑(`timeInterval` 미사용·deferred는 JS 배칭), 폴링의 백그라운드·유휴 예외, hold 스텝 무기한 대기.
- **추정**: 각 원인의 전력 기여도와 순위, display link 상시 구동이 패널 주사율 하향을 막는지, 100m 정확도에서 지하 GNSS 동작, 약전계 모뎀 전력.
- **확인 필요**: display link 콜백 빈도(60/120Hz), 잠금 중 JS 타이머 실행 여부, 실제 사용 패턴(직접 잠그는지, 화면을 켠 채 주머니에 넣는지), 서버 모드 여부(`getArrivalSource()`).

## 5. 수정안 후보

| # | 내용 | 위치 | 위험도 | 기대 효과 | 정확도 영향 |
|---|---|---|---|---|---|
| 1 | **비활성(AppState≠active) 시 표시용 틱 중단**, 스텝 경계는 `setTimeout`(다음 경계 시각)으로 전이 | `useGuidanceProgress.ts:79-84` | 낮음~중간 | 잠금 CPU 큼 | 낮음. 아래 주의 2건 선행 필요 |
| 2 | **틱 주기를 1초 초과로**: 승차 중은 분 단위 표시 + 30~60초 틱, 초 단위는 "도착 60초 전" 같은 임박 구간에만 | `useGuidanceProgress.ts:82`, `GuidanceNowCard.tsx`(`RideBody`), `RouteGuidanceScreen.tsx:135-142` | 중간(UX 변경) | 포그라운드 중간~큼(F-2·F-3 동시 해소) | 없음(표시 해상도만 변경) |
| 3 | **keep-awake를 필요한 구간으로 축소**: 대기 스텝과 하차·환승 N분 전만 | `RouteGuidanceScreen.tsx:246-257` | 중간(UX) | 포그라운드 가장 큼 | 없음. 알림은 OS 예약이라 무관 |
| 4 | memo 복구: `destinationOptions`를 시트 열림 때만 계산, 닫힌 `trainSelectEntries`는 상수 빈 배열, `listHeader` 메모, 헤더에 분 단위 값 전달 | `RouteGuidanceScreen.tsx:1031`, `:889-916`, `:965-1001`, `useGuidanceProgress.ts:136` | 낮음 | 작음~중간 | 없음 |
| 5 | hold 폴링 상한: 대기 스텝 진입 후 N분(예: 20분) 무변화면 백그라운드 폴링·keep-awake 해제, 또는 백그라운드 주기 60초 | `RouteGuidanceScreen.tsx:312-321`, `arrivalService.ts:791-805` | 중간 | 정상 흐름 작음, 꼬리 위험 큼 | 상한 이후 출발 감지 중단. 수동 확정으로 폴백 |
| 6 | 위치 정확도 하향: `Accuracy.Lowest`(iOS `kCLLocationAccuracyThreeKilometers`, `EXLocation.m:19-20`). 좌표를 쓰지 않으므로 생존 유지만 필요 | `guidanceBackgroundLocationTask.ts:133` | 낮음~중간 | 추정(중간) | 없음(좌표 미사용). 단 저정확도에서도 프로세스 생존이 유지되는지 실기기 확인 필요 |
| 7 | 진단 스냅샷 쓰기 제거 | `guidanceBackgroundLocationTask.ts:94-99` | 낮음 | 작음 | 없음 |

- 권장 순서: **3 → 1 → 2 → 4**, 그다음 5·6은 실측 뒤에 정한다.
- #1·#2 선행 주의(정확도):
  - 출발 감지가 `nowMsRef`를 쓴다(`RouteGuidanceScreen.tsx:727,739-741`). 틱이 느려지면 최대 한 주기만큼 낡는다 → `Date.now()`로 교체해야 한다.
  - `destinationPreferencesPending`의 15초 상한이 1Hz 틱에 기대어 풀린다(`:801-805`, 주석 `:798-800`) → 전용 `setTimeout`이 필요하다. 빠뜨리면 탑승 알림이 예약되지 않는다.
- `pausesUpdatesAutomatically: true`는 권하지 않는다. 일시정지되면 프로세스 생존이 끊겨 잠금 중 감지 설계가 깨질 수 있고, 재개 책임이 앱에 넘어온다(Apple 문서). B 범위에서 판단할 사안이다.

## 6. 실측 판별 실험

모두 Xcode로 직접 설치한 빌드(Instruments 연결 가능)와 실기기 iPhone 16 Pro 기준이다. 각 10분, 밝기 고정, 충전 케이블 분리 구간을 둔다.

1. **display link 상시 구동(F-2) 확인 — 가장 싸고 결정적.** Instruments Time Profiler로 승차 스텝에서 화면을 건드리지 않고 30초 기록한다. 메인 스레드에서 `-[RCTDisplayLink _jsThreadUpdate:]` 호출 빈도를 본다. 초당 60~120회면 사실, 타이머가 없는 화면(설정 등)과 비교해 0에 가까우면 대조 성립.
2. **keep-awake 기여(F-1).** 같은 승차 스텝에서 ① 현재 빌드 화면 켜짐 10분 ② 직접 잠금 10분의 배터리 감소율·기기 온도 체감을 비교한다. 설정 > 배터리의 앱별 "화면 켬/백그라운드" 분리 수치를 함께 받는다.
3. **잠금 중 틱(H1·B-2).** Console.app에서 기기 로그를 스트림하거나 틱 콜백에 임시 카운터 로그를 넣어 5분 잠금 후 횟수를 센다. 약 300회면 H1 확정.
4. **CPU 분해(F-3·B-2).** Instruments Activity Monitor 또는 Xcode Debug Navigator의 Energy Impact에서 길안내 화면과 홈 화면의 CPU%·wakeups를 비교한다. 수정안 #4만 적용한 빌드와 A/B 한다.
5. **무선(H4·B-3).** Energy Impact의 Network 항목으로 대기 스텝(폴링 있음)과 승차 스텝(폴링 없음)을 비교한다. 지상역과 지하역에서 각각 반복한다.
6. **위치(H3·B-1).** Energy Impact의 Location 항목을 `Balanced` 빌드와 `Lowest` 빌드로 A/B 하고, 잠금 5분 뒤에도 실험 3의 틱이 유지되는지(프로세스 생존) 함께 확인한다.
7. **Android 대조.** `adb shell dumpsys batterystats --reset` → 길안내 10분 → `adb shell dumpsys batterystats <패키지>`로 wakelock·모바일 라디오 활성 시간·CPU를 본다. `adb shell dumpsys gfxinfo <패키지>`로 프레임 수를 본다.

## 7. 공식 문서

- Apple — Optimizing iPhone and iPad apps to support ProMotion displays: https://developer.apple.com/documentation/quartzcore/optimizing-iphone-and-ipad-apps-to-support-promotion-displays
- Apple — `pausesLocationUpdatesAutomatically`: https://developer.apple.com/documentation/corelocation/cllocationmanager/pauseslocationupdatesautomatically
- Apple — Energy Efficiency Guide for iOS Apps, Reduce Location Accuracy and Duration: https://developer.apple.com/library/archive/documentation/Performance/Conceptual/EnergyGuide-iOS/LocationBestPractices.html
- React Native·Expo 동작 근거는 문서가 아니라 설치된 소스(`node_modules/react-native`, `node_modules/expo-location`)의 파일:라인으로 달았다.
