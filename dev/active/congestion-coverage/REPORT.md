판정: DONE

# congestion-coverage REPORT — ★B 구현

선택: ★B(SPEC 추천안, 브리프 지정 — 데이터 있는 열차를 가리지 않고 추가 호출 0)

## 커밋 (로컬, push 없음)
- CP1 `bf0f87c6` feat(congestion): 노선 응답 1회로 여러 열차 매칭 — useRealtimeLineCongestion
- CP2 `2d104b5d` feat(congestion): 모든 도착 카드에 열차별 혼잡도 — 미측정 열차는 1줄 캡션
- CP3 `a73598ee` fix(congestion): Train.id(`train_{btrainNo}_{statnId}`)를 btrainNo로 매칭 + 실패 폴링에도 5분 freshness 재판정
- REPORT 커밋 `6a3855ec`(+ 이 갱신 커밋, `git add -f`)

## 변경 파일
- 데이터: `src/services/congestion/realtimeCongestionService.ts`(TrainCongestionMatch 타입 measured/notMeasured/unavailable, `getRealtimeLineSnapshot`, `matchTrainCongestion`; `getRealtimeTrainCongestion` 제거), `src/hooks/useRealtimeLineCongestion.ts`(신규), `src/hooks/useRealtimeTrainCongestion.ts`(노선 훅 위 얇은 뷰 + status), `src/hooks/useCongestion.ts`(`realtimeStatus`, `includeRealtime` 옵션)
- 화면·카드: `src/screens/station/StationDetailScreen.tsx`, `src/screens/station/TrainSelectionScreen.tsx`, `src/components/station/ArrivalCard.tsx`, `src/components/train/SelectableTrainCard.tsx`, `src/utils/congestionDisplay.ts`(`CONGESTION_NOT_MEASURED_TEXT`)
- 테스트: `src/hooks/__tests__/useRealtimeLineCongestion.test.ts`(신규), `useCongestion.realtime.test.ts`, `realtimeCongestionService.test.ts`, `StationDetailScreen.congestion.test.tsx`, `TrainSelectionScreen.congestionDisabled.test.tsx`, `ArrivalCard.test.tsx`, `SelectableTrainCard.test.tsx`

## SPEC 항목별 반영
| SPEC | 반영 | 근거 |
|---|---|---|
| §2 ★B 모든 카드 매칭 | StationDetail이 `orderedTrains` 전체 id로 `useRealtimeLineCongestion` 1회 → 카드별 `matches.get(id)` | 산곡 테스트: 막대 1·캡션 2 |
| 추가 API 호출 0 / 화면당 노선 1회 | 훅 effect deps = 노선 key만, 열차 목록 변경은 render 중 재매칭. `fetchLineCongestion`의 30초 간격·31초 폴링·5분 freshness·키 없음/비지원 0회 그대로 재사용 | StationDetail 산곡 테스트 `fetchLineCongestion` toHaveBeenCalledTimes(1); 훅 테스트 "re-matches without another call", "31s 폴링", "unsupported → 0회" |
| §3 문구 | "이 열차는 혼잡도 측정 열차가 아니에요" 1줄, "아직" 제거 | Arrival/Selectable 테스트에서 "실시간 혼잡도 없음"·/아직/ 부재 단언 |
| §3 측정 열차 캡션 | 기존 `formatCongestionSource` 그대로 | 캡처 "11:05 기준 · 서울교통공사 실시간 · 단위 %" |
| §4 상태 매트릭스 | notMeasured만 캡션. 로딩(matches 비어 있음)·오류(snapshot null)·stale(observedAt>5분)·등급 없음 → unavailable → 숨김. 타입으로 구분 | 오류 시 캡션 0, 로딩 시 캡션 0 테스트(StationDetail·TrainSelection·훅·서비스) |
| §4 첫 카드 강조 | isFirst 테두리 유지, 캡션은 구분선 없음 | after-station-detail.png |
| §5 접근성 | 캡션 Text `accessible`, `accessibilityRole="text"`, `accessibilityLabel` = 보이는 문구, `typeStyle('caption1','500')`(기존 `sourceCaption` 스타일 재사용)·`labelAlt`, 신규 토큰 0, 라이브 리전 없음 | 컴포넌트 테스트 |
| §6 높이(px@1x) | StationDetail 114/239/114(SPEC 112/239/112), TrainSelection 선택 카드 116(SPEC 114) | ego-browser DOM 실측 |
| §7 TrainSelection | 선택 카드만 캡션, `realtimeStatus === 'notMeasured'`일 때만 | TrainSelection 테스트(오류 → 캡션 0 추가) |
| 이용자 제보 폴백 | 첫 카드에서 실시간 measured가 없을 때만 Firestore 요약 사용(`useCongestion({includeRealtime:false})`로 실시간 이중 폴링 제거) | 코드 |
| 추천 칸 ★·막대 규칙 | 미변경(`recommendCar`·`toCarBars`·0% 미측정·maxFontSizeMultiplier 무수정) | diff |

## 캡처 (gitignored — `dev/active/` 전체가 .gitignore:161, 로컬에만 존재)
- `dev/active/congestion-coverage/captures/after-station-detail.png`
- `dev/active/congestion-coverage/captures/after-train-selection.png`
- 방식: 임시 `src/QaTmpCov/Harness.tsx`(실제 ArrivalCard·SelectableTrainCard + 실제 `matchTrainCongestion`/`toCarBars`/`formatCongestionSource`, 산곡 fixture 인라인) + `index.js` 임시 교체, `CI=1 npx expo start --web --offline --port 19106`(샌드박스 밖), ego-browser CDP 390×844 @2x, `Page.setWebLifecycleState active` + `Page.captureScreenshot`. 실 API 0.
- 정리: 하니스 삭제, `git checkout -- index.js`, Expo TaskStop(19106 응답 000), ego-browser task finish(closed), `git status --short` 빈 출력.

## CP3 수정 (advisor 지적 반영)
- 매칭 키: 앱 `Train.id`는 `arrivalService`에서 `train_{btrainNo}_{statnId}`(src/services/arrival/arrivalService.ts:639 → dataManager.ts:316 `id: arrival.trainId`). 숫자 정규화만 하면 statnId 숫자가 붙어 매칭이 절대 안 되고, 모든 카드가 "측정 열차 아님"으로 오표기될 수 있었음 → `matchTrainCongestion`이 이 형식에서 btrainNo만 추출. (기존 단일 열차 훅도 같은 id를 넘겼으므로 기존 화면에서도 매칭 실패였을 가능성 — 실기기 확인 필요)
- freshness: 실패 폴링 시 `fetchLineCongestion`이 같은 lastSuccess 배열을 돌려줘 memo가 재계산되지 않던 회귀 → deps를 `fetched`(폴링마다 새 객체)로. 5분 초과 시 unavailable.
- RED(수정 되돌림) 2 failed → GREEN 22 passed (`logs/cp3-red-green.log`).

## 테스트 (RED→GREEN 로그: `dev/active/congestion-coverage/logs/`)
- CP1 RED `cp1-red.log`: 서비스 `matchTrainCongestion is not a function`, 훅 모듈 없음 → 8 failed. GREEN `cp1-green.log`: 20 passed.
- CP2 RED `cp2-red.log`: 4 suites, 9 failed. GREEN `cp2-green.log`: 43 passed.
- 추가: 산곡 재현(첫 카드 없음·둘째 있음·셋째 없음 → 막대 1·캡션 2), 노선 호출 1회, 오류 시 캡션 0, 로딩 시 캡션 0, notMeasured vs unavailable(훅·서비스·useCongestion), includeRealtime:false 폴링 0. 기존 "실시간 혼잡도 없음" 단언 갱신. 열차 전환 테스트는 "같은 노선 스냅샷 재매칭, 이전 열차 막대 미노출, 추가 호출 0"으로 의미 갱신(이전: 전환 시 loading 재진입).

검증:
- `npx jest src/screens/station src/components src/hooks src/services/congestion src/services/api src/utils src/models src/styles/__tests__ --watchman=false` → exit 0, Test Suites 239 passed, Tests 3483 passed (`logs/final-gates.log`)
- `npm run type-check` → exit 0
- `npx eslint --no-ignore --max-warnings 0 <변경 ts/tsx 16개>` → exit 0
- `npm run lint:typography` → exit 0
- 미검증: 다크 테마 렌더·실기기·실 API(산곡 실측은 fixture로만 재현), Codex 리뷰(브리프 미요청).

위험·영향 범위:
- StationDetail이 이제 모든 카드를 매칭 → 측정 열차가 여러 편이면 카드 높이 증가(측정 열차 수 × ~158px), CTA가 폴드 아래로 갈 수 있음(SPEC §6 예고).
- `useRealtimeTrainCongestion`이 노선 스냅샷 기반으로 바뀌어 TrainSelection 열차 전환 시 loading 재진입 없이 같은 스냅샷으로 즉시 재매칭(새 호출 없음). 매칭 기준(숫자부 정규화)은 동일.
- `getRealtimeTrainCongestion` export 제거 — src 내 다른 호출부 없음(grep 0건).
- stale·등급 없는 열차는 캡션 숨김(측정 열차 아님으로 오표기하지 않음).

되돌리는 법: `git revert a73598ee 2d104b5d bf0f87c6` (CP3 → CP2 → CP1 순; REPORT 커밋 6a3855ec·후속 갱신은 문서만). 의존성·설정 변경 없음.

사용 스킬:
- test-driven-development: Skill 미로드 — 방식만 적용(테스트 선작성 → RED 로그 → 구현 → GREEN 로그, CP3는 수정 되돌림 RED 재현).
- verification-before-completion: Skill 미로드 — 원칙 적용: 최종 게이트를 파이프 없이 exit code로 재실행(초기 PIPESTATUS 빈 값 문제 발견·교정).
- ego-browser: `ego-browser skill` v2.3.1 가이드 읽고 CDP 뷰포트·캡처에 사용.

테스트: 위 "테스트" 절 (신규 1 파일 + 6 파일 갱신, RED→GREEN 로그 4개).
기존 실패: 없음 (지정 jest 범위 전체 통과).

## 확인 필요
- 다크 테마에서 캡션 대비(labelAlt #989BA2) 미검증(SPEC §5와 동일).
- 등급이 하나도 없는 측정 열차(rate만 있음)는 "unavailable"로 캡션 숨김 처리 — 필요하면 notMeasured로 바꿀지 PM 판단.
