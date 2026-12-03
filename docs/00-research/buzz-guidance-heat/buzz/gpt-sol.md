# LiveMetro 실시간 길안내 발열·배터리 — B 독립 검토

## 결론

**화면이 켜진 상태는 자동 잠금 제한부터, 실제 잠금 상태는 iOS 위치 서비스와 대기 스텝의 실시간 구독부터 분리해 측정한다.** 제품 변경은 **① keep-awake 축소 → ② 표시용 1Hz tick 국소화 → ③ 위치 정확도 단독 실험** 순서가 타당하다. `Balanced + pausesUpdatesAutomatically: false`는 잠금 중 위치 비용의 유력 후보다. 지하에서 GPS·Wi-Fi·셀룰러가 계속 켜진다는 주장과 1Hz React 렌더가 120Hz를 유지시킨다는 주장은 확인되지 않았다.

위치 좌표를 바꿔도 현재 경로 계산의 입력은 그대로다. 다만 **위치 업데이트 중단이 잠금 중 JS 실행을 줄이면 탑승·환승 출발 감지와 아직 예약되지 않은 알림을 놓칠 수 있다.** iPhone 16 Pro의 실측이 없어 아래 순위는 실험 우선순위다. 검토한 앱 소스는 기준 `0862493b`와 일치하며, Expo 매핑은 lockfile과 동일한 로컬 `expo-location 55.1.14`로 확인했다. preview 바이너리의 실제 네이티브 버전은 확인하지 못했다.

## 근거

### iOS 위치 설정

| 설정 | 실제 적용 및 전력 해석 |
| --- | --- |
| `pausesUpdatesAutomatically: false`, `activityType: OtherNavigation` | Expo가 그대로 `CLLocationManager`에 설정한다. Apple은 `OtherNavigation`에 열차를 명시하고 정차 시 자동 일시정지 판단에 활용한다고 설명한다. 현재 설정은 그 자동 일시정지와 이에 따른 하드웨어 절전 기회를 허용하지 않는다. iOS의 개별 무선 장치 선택과 가동 시간은 별도다. 일시정지를 허용하면 앱이 필요한 시점에 업데이트를 다시 시작할 책임이 있다. [Apple — 자동 일시정지](https://developer.apple.com/documentation/corelocation/cllocationmanager/pauseslocationupdatesautomatically) · [OtherNavigation](https://developer.apple.com/documentation/corelocation/clactivitytype/othernavigation) |
| `accuracy: Balanced`, `distanceInterval: 200` | iOS 요청 정확도는 `kCLLocationAccuracyHundredMeters`이고 `distanceFilter`는 직전 전달 위치 기준 200m다. 거리 필터는 위치 업데이트 이벤트 조건이다. 정확도는 요청치이며, 실제 오차나 지하의 센서 사용량은 측정이 필요하다. Apple은 요구에 맞는 낮은 정확도와 큰 거리 필터가 절전에 도움이 된다고 설명한다. [Apple — 위치 서비스와 전력](https://developer.apple.com/documentation/corelocation/getting-the-current-location-of-a-device) · [distanceFilter](https://developer.apple.com/documentation/corelocation/cllocationmanager/distancefilter) |
| `timeInterval: 60_000`, deferred 60초·200m | `timeInterval`은 Android 옵션이다. 이 Expo iOS 구현은 활성 상태에서 위치를 지연 없이 전달하고 비활성/백그라운드에서는 **위치 이벤트가 도착할 때** 누적 200m와 위치 타임스탬프 차이 60초를 모두 만족하면 JS 태스크에 배치를 전달한다. 60초 주기 수집이나 콜백을 보장하는 타이머가 아니다. 배치를 늘리면 JS 전달·저장 횟수는 줄 수 있지만 iOS 수집 전력이 같은 비율로 줄 근거는 없다. |
| `showsBackgroundLocationIndicator: true` | Always 허용 시 상태 표시줄의 파란 막대/표시로 위치 사용을 알리는 설정이다. 백그라운드 전달에는 별도의 `allowsBackgroundLocationUpdates`가 쓰인다. 화면을 켜 두는 정책이나 위치 정확도를 바꾸지 않으므로 발열 수정 대상으로 보기 어렵다. [Apple — 위치 표시](https://developer.apple.com/documentation/corelocation/cllocationmanager/showsbackgroundlocationindicator) · [백그라운드 전달](https://developer.apple.com/documentation/corelocation/cllocationmanager/allowsbackgroundlocationupdates) |

앱 설정은 `app.json:39-42,94-101`, 등록 옵션은 `src/services/guidance/guidanceBackgroundLocationTask.ts:109-147`에 있다. Expo 구현은 `node_modules/expo-location/ios/TaskConsumers/EXLocationTaskConsumer.m:43-77,83-94,111-162`와 `ios/EXLocation.m:25-52`, 옵션 플랫폼은 `src/Location.types.ts:120-125`를 참조했다(로컬 의존성). Expo SDK 55 문서와 React Navigation 문서 URL은 HTTP 403을 반환해 추가 요청을 중단했다. Expo 등록 시 일반 위치 업데이트와 significant-change 모니터링이 함께 시작된다. 저전력 significant-change 이벤트만으로 기존 잠금 상태의 연속 실행을 대체할 수 있다고 가정하면 안 된다. [Apple — 백그라운드 위치 실행](https://developer.apple.com/documentation/corelocation/handling-location-updates-in-the-background)

### 사실 / 추정 / 확인 필요

| 가설 | 판정 | 코드 및 확인할 사항 |
| --- | --- | --- |
| H1. 잠금 중 1Hz와 30초 작업 지속 | **코드상 허용, 실제 지속 여부 미확인** | 화면 포커스와 OS `AppState`는 별도다. 1Hz는 포커스·스텝 존재로 게이트하고 완료 여부조차 보지 않는다. 구독은 포커스된 탑승·환승 대기에 한정하며 활성 세션이면 bg/idle 예외다. 위치가 잠금 중 실행을 지원해도 임의 JS 타이머가 일정한 주기로 계속 실행된다는 보장은 없다. 잠금·홈 이동·다른 앱 화면 전환을 나눠 확인한다. `RouteGuidanceScreen.tsx:157-175,219-235,297-321`, `useGuidanceProgress.ts:76-84`, `arrivalService.ts:787-805,858-874`. [React Native — AppState](https://reactnative.dev/docs/0.83/appstate) |
| H2. keep-awake와 ProMotion | **자동 잠금 제한 확인, 120Hz 유지 추정 기각** | iOS Expo 모듈은 `UIApplication.isIdleTimerDisabled`를 바꾼다. 활성 세션의 포커스 상태에서 사용자가 화면을 켜 둔 시간이 늘어나는 경로다. 1Hz는 화면 함수 재실행을 만들고 헤더 막대의 너비·위치도 바꿀 수 있다. memo 자식·native commit·실제 패널 주사율은 각각 별개다. `RouteGuidanceScreen.tsx:246-257,925-932,965-1011`, `GuidanceHeader.tsx:49-52,96-99`, `node_modules/expo-keep-awake/ios/KeepAwakeModule.swift:50-54`. [Apple — idle timer](https://developer.apple.com/documentation/uikit/uiapplication/isidletimerdisabled) · [ProMotion](https://developer.apple.com/documentation/quartzcore/optimizing-iphone-and-ipad-apps-to-support-promotion-displays) |
| H3. 지하에서 위치 무선 전력 증가 | **가능, 무선별 상시 탐색은 미확인** | 앱 루트가 활성 세션 단위로 위치를 시작하므로 GPS를 계산에 쓰지 않는 탑승 중에도 켜진다. iOS는 환경과 요구 정확도에 맞춰 무선을 선택한다. 지하에서 fix가 드물어도 소비가 낮다는 뜻은 아니며, 콜백 횟수로 GNSS 가동률을 알 수는 없다. `App.tsx:62-69`, `useGuidanceBackgroundLocationSync.ts:21-49`. [Apple — 위치 서비스와 전력](https://developer.apple.com/documentation/corelocation/getting-the-current-location-of-a-device) |
| H4. 30초 네트워크와 약전계 | **전송 경로 확인, 모뎀 비용 추정** | 직접 모드는 캐시·제한을 거쳐 HTTP를 사용한다. 서버 모드는 Firestore 리스너가 신선하면 30초 타이머가 재조회를 건너뛴다. 리스너 오류 후 재연결, 최신 스냅샷 미확보 시 단건 조회, 누락·만료·변환 실패 시 정책에 따른 직접 조회가 가능하다. 타이머 횟수로 네트워크 횟수나 모뎀 가동 시간을 추정하지 않는다. `useRealtimeTrains.ts:230-248`, `arrivalService.ts:446-489,530-553,787-805`. [Apple — 배터리 사용 분석](https://developer.apple.com/documentation/xcode/analyzing-your-app-s-battery-use) |

**추가 비용 후보.** 위치 태스크는 미복원일 때만 hydrate하며, 위치가 담긴 배치에서만 좌표 배열을 직렬화해 AsyncStorage에 쓴다. 해당 진단 스냅샷을 읽는 앱 소비자는 소스 검색에서 발견되지 않았다. 위치 이벤트가 드문 구간에서는 콜백 기반 TTL 확인도 늦을 수 있고, 태스크 오류 분기는 TTL 확인 전에 반환한다. 앱 루트에도 TTL 타이머와 포그라운드 복귀 확인이 있다. `guidanceBackgroundLocationTask.ts:46-99`, `useGuidanceBackgroundLocationSync.ts:51-68`.

## 수정안 후보

1. **활성 화면의 keep-awake 시간 축소.** `RouteGuidanceScreen.tsx:246-257`에서 포커스와 `AppState === 'active'`를 함께 확인하고, 우선 OS 자동 잠금을 허용하는 안을 비교한다. 계속 표시가 필요한 UX라면 화면이 이미 켜져 있을 때만, 새 탑승/환승 ETA 또는 계산된 하차 시각이 임박한 짧은 창에 한정한다(예: 60초, 실험값). ETA가 없거나 지원 기간을 지나면 해제하고, 열차 갱신으로 창이 무한 연장되지 않게 상한을 둔다. **위험 낮음~중간 · 기대 효과 큼(화면 켜짐 시간이 줄 때).** 잠든 화면을 JS로 깨우는 정책은 아니므로 기존 알림을 유지한다. 사용자가 더 빨리 잠금 상태로 들어가므로 잠금 중 감지·갱신의 기존 한계가 더 자주 드러날 수 있다.

2. **표시 시계와 상태 전환을 분리.** `useGuidanceProgress.ts:73-103,131-138`와 `RouteGuidanceScreen.tsx:359-403,702-863,965-1035`에서 분 단위 ETA·보조열차와 초 단위 대기 칩·환승 도보 표시를 구분한다. 초가 필요한 부분에만 화면 활성 중 1Hz를 두고, 분 표시와 다음 정차 행은 값이 바뀌는 경계에 업데이트한다. 상위에는 앵커와 현재 스텝을 두고, 승차→환승/하차 시각과 15초 종점행 선호 제한에는 각각 실제 시각에 따른 다음 전환을 둔다. 열차 응답 시 `Date.now()`로 출발 판정하고 하차 예정은 앵커에서 절대 시각으로 계산한다. 복귀 시 현재 시각으로 재계산하며, 완료/만료 시 표시 tick을 정리한다. **위험 중간 · 기대 효과 중간(JS 렌더/타이머), 열 감소 폭 미확인.** 상위 tick을 통째로 60초로 바꾸면 환승 구독 시작·알림·완료가 늦어지고, 30초 출발 판정에 오래된 시각이 들어갈 수 있다. 백그라운드 표시만 멈추고 운영상 필요한 타이머·구독을 유지한다.

3. **iOS 위치 정확도 한 단계 완화부터 실험.** `guidanceBackgroundLocationTask.ts:127-147`의 `Balanced`를 iOS에서만 `Low`(약 1km 요청)로 바꾼 비교군을 만들고 pause·distance·deferred는 고정한다. 이미 등록된 태스크는 즉시 성공 반환하므로 신규 등록으로 옵션을 검증한다. **위험 중간 · 기대 효과 중간~큼 가능(위치가 주 비용일 때).** 경로 계산에는 좌표가 없지만 콜백 빈도·잠금 실행·TTL 확인이 달라질 수 있다. `pausesUpdatesAutomatically: true`, significant-change 전용, 탑승 구간 위치 중단은 **위험 높음**이다. 특히 절전으로 잠들면 다음 환승 시 구독을 재개할 JS가 실행되지 않을 수 있다. 명시적 재개 경로와 잠금 중 수용 조건을 입증한 뒤 검토한다.

4. **스냅샷 저장과 대기 구독은 측정 후 후속 후보로 둔다.** `guidanceBackgroundLocationTask.ts:46-99`의 진단 저장을 제한하면 직렬화·I/O를 줄일 수 있다(**위험 낮음 · 기대 효과 작음**). 세션 판정·TTL·종료는 계속 수행한다. 30초 대기 구독 완화는 **위험 높음 · 무선 과다 구간에서만 효과 기대**다. `departureDetection.ts:56-103,123-126`은 연속 스냅샷을 비교하고 직전 후보의 ETA를 현재 판정 시각에 0~30초로 제한한다. 간격을 늘리면 관측 창을 놓쳐 수동 탑승이 늘 수 있으며, 구독을 끄면 후속 열차의 예약·재예약도 놓친다. 이미 OS에 예약된 하차 알림은 앱이 실행되지 않아도 배달될 수 있지만, 새 예약과 일정 보정은 JS가 필요하다. `RouteGuidanceScreen.tsx:702-780,806-871`, `alightAlertService.ts:126-170`. [Apple — 로컬 알림 예약](https://developer.apple.com/documentation/usernotifications/scheduling-a-notification-locally-from-your-app)

## 실측 판별 실험

1. **기준 기록.** 같은 iPhone 16 Pro, iOS/preview 런타임, 권한·정확한 위치 설정, 밝기·자동 잠금·저전력 모드, 경로·이동 방향·전파 조건을 맞춘다. 충전 없이 비슷한 시작 온도에서 대기→탑승→환승 경로를 반복하고, 화면이 계속 켜진 구간과 수동 잠금한 구간을 각각 기록한다. iOS 26 이상은 Power Profiler로 디스플레이·프로세스 CPU/GPU·시스템 전력·thermal state를 비교한다. 잠금 지속 여부는 연결이 수면을 바꿀 수 있으므로 기기 자체 트레이스로도 확인한다. Time Profiler·네트워크 트레이스와 함께 tick/렌더, 위치 배치, 리스너/HTTP, 스텝·알림 시간을 맞춘다. 배터리 잔량 %만으로 판정하지 않는다. [Apple — Power Profiler](https://developer.apple.com/documentation/xcode/measuring-your-app-s-power-use-with-power-profiler)
2. **한 변수만 바꾼다.** A/B① keep-awake만 해제하고 동일한 무입력 패턴에서 화면 켜짐 시간과 포그라운드 전력이 함께 줄어드는지 본다. ② 같은 화면 켜짐 조건에서 표시 tick만 격리해 JS 실행·React commit 수가 줄어드는지 본다. ③ 잠금 상태에서 `Balanced` vs `Low`를 비교한다. 잠금 상태에 한해 위치 OFF 대조군을 두면 비용의 상한을 볼 수 있지만, JS·네트워크가 함께 중단되면 절감량에는 간접 효과가 포함된다. ④ 네트워크는 같은 역에서 fresh 서버 리스너와 stale/missing 폴백·직접 HTTP를 구분해 실제 전송량·횟수를 대조한다. 위치·약전계 전력에 대한 결론은 잠금/지하를 포함한 반복에서 판단한다.
3. **정확도 통과 기준.** 기준 대비 잠금 중 탑승·환승 자동 진행의 누락·오탐이 늘지 않고, 4초 취소 창과 수동 보정이 유지되어야 한다. 이미 예약한 하차 알림의 시각과 세션당 중복 방지, 보정 후 재예약, 잠금 후 첫 환승 알림, 오프라인 복귀의 오래된 데이터 처리, 도착·종료·3시간 TTL 이후 추적 정리를 확인한다. 실패하면 해당 절전안의 사용자 영향으로 기록한다.

검증 범위는 정적 소스·공식 문서 검토다. 기기 계측, 앱 서버·Firebase 호출, 앱 코드 변경은 수행하지 않았다.
