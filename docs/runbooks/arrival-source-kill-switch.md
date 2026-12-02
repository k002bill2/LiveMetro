# 도착 소스 킬 스위치 runbook (#470)

production 포함 모든 채널의 도착·열차 위치 소스 기본값은 `server`다(#470, 영환님 2026-12-01 결정 — 채널 분기 복원 안 함). 장애 시 앱을 per-device direct 호출로 되돌리는 절차다. 계약: `docs/realtime-arrival-contract.md` v1.4.

## 1. 언제 쓰나
- 수집기·Functions 장애로 서버 문서(`realtimeArrivals/*`, `realtimePositions/all`)가 낡은 채 지속될 때
- 공유 서울 API 키 한도 소진 위험이 서버 측에서 커질 때

## 2. 정확한 철자
```
EXPO_PUBLIC_ARRIVAL_SOURCE: direct
```
앱은 값을 `trim().toLowerCase()`로 정규화해 `direct`면 direct, 그 외(미설정·빈 값·`server`·알 수 없는 값)는 모두 server로 처리한다. 오타(`dirct`)는 조용히 server가 되므로 철자를 정확히 쓴다. 값은 리터럴 `direct`만 쓴다(`${{ secrets.X }}`·변수 참조는 CI 검사에서 거부). CI(`__tests__/arrivalSourceConfig.test.ts`)가 워크플로·`eas.json`의 설정 값이 `server`/`direct`인지 검사한다.

## 3. 적용
**OTA**
1. `.github/workflows/preview-ota.yml` publish job의 env에 위 한 줄을 추가한다(고위험 경로 — 리뷰 필수).
2. 머지 후 workflow_dispatch로 실행한다. `channel` input은 단일 선택이므로 영향 채널마다 각각 dispatch한다(보통 production → preview).
3. 워크플로 소요는 Actions 실행 기록의 실제 소요 시간을 확인한다.
4. 적용 시점: `app.json`의 `updates.fallbackToCacheTimeout`이 `0`이라 기기는 백그라운드로 다운로드한 뒤 **다음 콜드 스타트**부터 적용한다(앱을 2회 재시작해야 바뀐다). 발행 직후 안 바뀌어도 실패로 단정하지 않는다.

**EAS 빌드**
1. EAS 환경 변수에 `EXPO_PUBLIC_ARRIVAL_SOURCE=direct`를 설정한다(`eas env:update`의 `--environment`는 재설정이므로 변경 전 스냅샷).
2. 재빌드한다.

- 이 경로는 **새로 배포하는 바이너리 전용**이다. 이미 설치된 기기는 OTA로 처리하므로 장애 대응 1순위는 OTA다.
- EAS 원격 변수는 CI 철자 검사(`__tests__/arrivalSourceConfig.test.ts`) 밖이다. 설정 후 `eas env:list --environment <env>`로 철자를 확인한다(`dirct`는 조용히 server가 된다).
- 해제할 때는 원격 변수를 삭제한다. 남겨 두면 이후 EAS 빌드가 계속 direct로 나간다(OTA 번들은 `--skip-bundler`라 영향 없음).
- 확인 이력: 2026-12-02 기준 production·preview EAS 원격 env에 `EXPO_PUBLIC_ARRIVAL_SOURCE`는 없다.

## 4. 되돌리기
추가한 줄(또는 EAS 변수)을 삭제하고 같은 방법으로 재발행·재빌드한다. 기본값 server로 복귀한다.

## 5. 확인
- 설정 > OTA 행의 update ID가 방금 발행한 것인지 확인
- direct 동작 확인: 서버 모드도 문서가 낡으면 direct로 폴백하므로 화면만으로는 구분되지 않는다. 구분 신호는 (a) 서버 문서가 신선한 상태에서도 「마지막 갱신」이 문서 fetchedAt이 아니라 기기 호출 시각으로 바뀜, (b) 네트워크 로그상 swopenapi 직접 호출 발생.

## 6. 주의
- 값은 번들 타임에 inline되므로 **재발행 없이는 반영되지 않는다**.
- production 기본값 server는 #470 결정이며 장애가 아닌 정상 동작이다.
- direct는 기기별 직접 호출이라 서울 API 일일 한도(1,000회)·30초 폴링 규칙을 그대로 따른다.
