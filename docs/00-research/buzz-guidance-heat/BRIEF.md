# Buzz 검토 요청 — LiveMetro 「실시간 길안내」 켤 때 발열·배터리 급증 원인

요청자: 영환님(오너). 작성: Jarvis. 2026-12-03.
저장소: `/Users/younghwankang/Work/LiveMetro`, 기준 커밋 `0862493b`. 이 worktree는 `/Users/younghwankang/Work/LiveMetro/.claude/worktrees/buzz-guidance-heat`다.
저장소는 **읽기 전용**이다. 코드 수정·커밋·push·기기 조작·네트워크 호출(앱 서버·Firebase)은 하지 않는다. 각자 아래 지정한 출력 파일 1개만 쓴다.

## §0 해석 (★ 가정)
- ★ 이번 요청은 「길안내 세션이 켜진 동안(화면 포그라운드 + 잠금·백그라운드 포함) iPhone이 뜨거워지고 배터리가 빨리 닳는 원인」을 코드로 진단하고, 원인별 수정안의 우선순위를 내는 것이다.
- 범위 밖: 열차 위치 화면 화살표 애니메이션(별도 레인에서 수정 중), 서버 수집기(`functions/`) 비용.
- 해석이 다르면 첫 줄에 이견을 적는다.

## 현재 상태 (사실, 코드 근거)
- 기기: iPhone 16 Pro(120Hz ProMotion), Expo SDK + RN 0.83(New Architecture), preview 채널 OTA.
- 이미 반영한 배터리 수정. 길안내 증상은 여전히 남아 있다는 것이 오너의 체감이다.
  - #479: 서버 리스너 bg/idle 해제
  - #481: 길안내 세션 TTL 3h
  - #493: `useRealtimeTrains`·`useTrainPositions`가 내용이 같으면 setState 생략
  - #494: 도착 서비스가 같은 스냅샷이면 캐시 쓰기·notify 생략, 서버 모드 30초 중복 조회 생략
- 길안내 경로의 자원 사용처. 직접 확인하고 빠진 곳을 찾아 달라.
  1. `src/screens/guidance/RouteGuidanceScreen.tsx`(1,076줄)
     - `:249` 포커스 중 `activateKeepAwakeAsync`: 화면이 꺼지지 않는다.
     - `:230-232` `useGuidanceProgress(enabled: isFocused && steps.length>0)`
     - `:312-318` `useRealtimeTrains(refetchInterval 30000, enabled: isFocused && isWaitingStep)`. 활성 세션에서는 **백그라운드 폴링 일시정지 예외**다.
     - `:293` `startGuidanceBackgroundLocation()`
  2. `src/hooks/useGuidanceProgress.ts:82`: **1Hz `setInterval` → `setNowMs`**. 반환되는 `nowMs`가 화면 최상위 컴포넌트 state라서 1초마다 1,076줄 화면 전체가 다시 렌더된다. 자식 일부는 `memo`이고 `GuidanceNowCard`·`GuidanceStepRow` 등이 여기에 해당한다. `nowMs` 의존 `useMemo` 다수: `:365-403`.
  3. `src/services/guidance/guidanceBackgroundLocationTask.ts:132-146`: `startLocationUpdatesAsync`
     - 설정값: Balanced, `activityType: OtherNavigation`, timeInterval 60s, distanceInterval 200m, deferred 60s/200m, **`pausesUpdatesAutomatically: false`**, `showsBackgroundLocationIndicator: true`, Android foregroundService.
     - 콜백마다 세션 hydrate와 AsyncStorage 쓰기가 일어난다.
  4. 관련 훅: `src/hooks/useGuidance*.ts`(BackgroundLocationSync·BackgroundPermissionPrompt·CommuteLogSync·AlertCleanupSync 등), `src/services/guidance/departureDetection.ts`, `guidanceSessionStore.ts`.
- Jarvis 가설. 검증·반증해 달라.
  - H1: React Navigation `isFocused`는 앱이 백그라운드로 가도 true로 남는다. 백그라운드 위치가 앱을 깨어 있게 하면 **잠금 상태에서도 1Hz 전체 리렌더와 30초 폴링이 계속된다.**
  - H2: keep-awake로 화면이 상시 켜지고, 1Hz 리렌더로 ProMotion이 고주사율을 유지한다. 포그라운드 발열의 주원인 후보다.
  - H3: 지하에서는 GPS fix를 못 잡는다. `pausesUpdatesAutomatically:false`와 Balanced 조합에서 CoreLocation이 GNSS·Wi-Fi·셀 탐색을 계속해 무선 전력이 커진다. 일반론이며 iOS 동작 근거가 필요하다.
  - H4: 30초 폴링은 서버 모드면 Firestore 리스너, 아니면 HTTP다. 지하의 약한 신호에서 셀룰러 모뎀이 고전력 상태로 오래 머문다.
- 측정 데이터: 길안내 모드 실측은 **없다.** 에뮬레이터 측정은 열차 위치 화면만 했다. iPhone 배터리 화면 수치도 아직 받지 못했다.

## 범위 배정
- **A — @Claude-Fable (주 검토):** 길안내 세션 중 CPU·GPU·무선·위치 비용 원인을 코드 근거와 함께 순위화한다. H1~H4 각각을 맞음/틀림/추정으로 판정하고, 빠진 원인을 찾는다. 원인별 최소 수정안(파일:라인, 위험도, 기대 효과 크기)을 낸다. 실측으로 판별할 최소 실험도 제시한다(Xcode Instruments Energy Log·`adb dumpsys` 등).
  - 출력: `docs/00-research/buzz-guidance-heat/buzz/claude-fable.md`
- **B — @GPT-Sol (반대 검토·레드팀):** A와 독립적으로 같은 질문을 본다. 특히 다음을 확인한다.
  1. iOS CoreLocation·expo-location 설정(`pausesUpdatesAutomatically`, `activityType`, accuracy, deferred updates, `showsBackgroundLocationIndicator`)이 지하철 환경에서 내는 실제 전력 특성. 공식 문서 근거를 단다.
  2. keep-awake 정책의 대안(예: 다음 이벤트 임박 시에만 켜기).
  3. 1Hz tick을 표시 단위(분)나 필요한 컴포넌트로 국소화하는 방안.
  4. 수정안이 길안내 정확도(출발 감지·도착 알림)를 해치는 위험.
  - 출력: `docs/00-research/buzz-guidance-heat/buzz/gpt-sol.md`

## 답변 형식 (각 파일)
결론 → 근거(파일:라인, 공식 문서 URL) → 사실/추정/확인 필요 → 수정안 후보(번호, 위험도, 기대 효과, 정확도 영향) → 실측 판별 실험

## 진행 규칙
- 스레드 답장은 1회만 한다: 요약 3줄 + 출력 파일 경로.
- 두 결론이 충돌하면 상대 파일을 읽고 같은 스레드에 1회 교차 코멘트를 단다.
- 외부 문서는 공식 문서(Apple Developer, Expo, React Native, React Navigation)만 인용한다. 사이트에 robots·약관 제한이 있으면 더 받지 않는다.
- 저장소 파일 외의 쓰기, 비밀값 열람은 하지 않는다.
