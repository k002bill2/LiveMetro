# REPORT — congestion-ui (실시간 혼잡도 화면 복원)

결론: CP1·CP2·문서(8) 완료·로컬 커밋 3건. **렌더 캡처(10)만 BLOCKED** — Expo web 하니스 번들 실패로 after-0{2,4,5}.png 미생성.

## 커밋 (로컬, push 안 함)
- a8f06404 feat: 실측 rate 매핑·실시간 출처 추천 게이트 면제·0% 미측정 (CP1)
- 93081389 feat: StationDetail·TrainSelection 칸별 혼잡도 복원 (CP2)
- 3037e227 docs: EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY 문서화 (8)

## 변경 파일
- src/utils/congestionDisplay.ts — CarBar·toCarBars(carNumber 배치·빈 칸=정보 없음)·등급→톤·carBarA11yLabel·carBarValueText·formatCongestionSource(KST)
- src/utils/carRecommendation.ts — recommendCar(cars, { realtime }) 게이트 면제, rate 0 제외, 동일 등급은 낮은 rate 우선
- src/models/congestion.ts — TrainCongestionSummary.source?: 'realtime' | 'crowd' (선택 필드, 기존 소비자 불변)
- src/services/congestion/realtimeCongestionService.ts — source:'realtime' 부여, isRealtimeCongestionAvailable(lineId)(키+지원 노선)
- src/components/station/ArrivalCard.tsx, src/components/train/SelectableTrainCard.tsx — carBars·congestionCaption prop(기존 carCongestion 호환), 정보 없음 회색 막대+"–", 막대 아래 실측 %, 최소 채움 4px, 라벨 형식 통일, 빈 행 문구 교체, SelectableTrainCard showEmptyCongestion prop
- src/screens/station/StationDetailScreen.tsx, TrainSelectionScreen.tsx — TODO(혼잡도) 해제, `trainCongestion = null` 삭제, useCongestion 구독 조건, 히어로 부제 조건부 복원
- docs/claude/api-reference.md — 키 단락
- 테스트: src/utils/__tests__/congestionDisplay.test.ts(확장), carRecommendation.realtime.test.ts(신규), src/components/train/__tests__/congestionBars.realtime.test.tsx(신규), TrainSelectionScreen.congestionDisabled.test.tsx(게이트 가드로 재작성), TrainSelectionScreen.test.tsx(skip 해제·실데이터 형태), ArrivalCard/SelectableTrainCard.test.tsx(문구), StationDetailScreen.lineSwitch.test.tsx(useCongestion mock 추가)

## SPEC 항목별 반영
| SPEC | 반영 | 근거 |
|---|---|---|
| §2 ★A 첫 카드/선택 카드만 | ✅ | StationDetail idx===0만 carBars, TrainSelection isSel만 |
| §3 출처 캡션 | ✅ (카드 내부 막대 아래) | 선택: ★카드 내부(섹션과 함께 표시·숨김되어 §5 매트릭스가 자동 보장). 시안은 "카드 바로 아래" — 위치 차이 확인 필요 |
| §3 히어로 부제 복원(지원 노선만) | ✅ | congestionDisabled 테스트 (a)(b) |
| §4-1 rate 높이·등급 색 | ✅ | toCarBars 테스트, 47.78%·등급1→#00BF40 RNTL |
| §4-2 실시간 게이트 면제 | ✅ | recommendCar realtime 테스트 |
| §4-3 rate 0 정보 없음·추천 제외 | ✅ | S7388→추천 3, "6호차 혼잡도 정보 없음" |
| §4 칸 수 carNumber 기준 | ✅ | 7호선 8개 막대(§8-1) |
| §5 (a) 비지원/키 없음 | ✅ | DOM 없음 + autoSubscribe false |
| §5 (b) 없음/5분 초과 문구 | ✅ | "실시간 혼잡도 없음 / 이 열차의 칸별 정보가 아직 없어요" (5분 컷은 #542 서비스 상수가 null 반환 → 화면은 (b)) |
| §5 (c) 로딩 빈 행 숨김 | ⚠️ 부분 | useCongestion.loading(Firestore 구독 기준) 사용. 실시간 첫 응답 전 상태는 훅이 노출하지 않음 → 확인 필요 |
| §5 >100% | ✅ | 채움 100% + 라벨 실측값 |
| §6 접근성 라벨 | ✅ | "3호차 혼잡 85%", 추천 칸 "N호차, 추천 칸, 여유 11%, 선택하려면 두 번 탭", 캡션 "00시 18분 기준…" |
| §11 ① 실측 % 텍스트 | ✅ | 막대 아래 %, 신규 토큰 없음 |
| §8-8 캡처 대비 | ❌ BLOCKED | 캡처 미생성 |

## 캡처 (10) — BLOCKED
- BLOCKED: 임시 하니스(index.js → CongestionHarness.tsx)로 Expo web(:19106, --offline) 기동 후 ego-browser 390×844@2x 캡처 시도. Metro가 `__tests__` fixture JSON import를 거부해 번들 실패(fixture 복사본으로 교체했으나 Metro가 이전 오류 상태 유지), 시간 내 렌더 확인 못 함. 하니스는 원복함(`git checkout -- index.js`, 하니스·복사 fixture 삭제, git status clean).
- 참고: 샌드박스 안에서는 로컬 포트 바인딩이 막혀 Expo는 샌드박스 밖에서 실행했다(`sandbox.network.allowLocalBinding`로 허용 가능).
- 시안 캡션 주석 대조표(4호차 등급색, 6·8호차 정보 없음)는 렌더 대신 RNTL로만 검증: 4호차 fill=#00BF40(여유), 6·8호차 라벨 "정보 없음"·"–" 2개.

## 검증 (fresh 실행)
- `npx jest src/screens/station src/components/train src/hooks src/services/congestion src/models src/styles/__tests__ --watchman=false` → Test Suites 85 passed, Tests 1351 passed (CP2 커밋 직전). 이후 테스트 2개 파일의 env 접근만 바꾸고 `src/screens/station` 재실행 146 passed.
- `src/components/station`·`src/utils` 추가 실행: CP1 48 suites/727 passed, 카드 4개 파일 54 passed.
- `npm run type-check` → exit 0 (CP1·CP2 각각).
- `npx eslint --no-eslintrc -c .eslintrc.js <변경 ts/tsx> --max-warnings 0` → exit 0 (`expo/no-dynamic-env-var` 2건 수정 후).

검증: 위 jest·type-check·eslint 실행. 렌더 캡처·실기기·다크 테마 대비·실 API 미검증.
위험·영향 범위: ArrivalCard·SelectableTrainCard 공통 막대 렌더(라벨·빈 행 문구 변경) — 다른 호출부가 carCongestion만 넘기면 기존 congFromPct 경로 유지. 키 미설정 빌드는 혼잡도 전부 숨김(이전과 동일한 "꺼짐"). 지원 노선+키 설정 빌드는 선택 열차 1건당 31초 폴링 발생(API 한도 영향).
되돌리는 법: `git revert 3037e227 93081389 a8f06404` (또는 브랜치 폐기). 런타임 off는 EXPO_PUBLIC_DATA_GO_KR_SERVICE_KEY 미설정.

사용 스킬: 없음 — 25분 제한으로 Skill 로드 생략(react-native-development·test-driven-development 절차는 RED→GREEN 수동 적용). ego-browser: `ego-browser skill` 가이드 읽고 사용.
테스트: CP1 유틸 테스트 RED(14 failed: 함수 미존재) → GREEN(727 passed). 카드·화면 테스트는 구현 후 작성(RED 증거 없음 — 확인 필요).
기존 실패: 없음 (대상 스위트 전부 통과).
서브에이전트: 사용 안 함 — CP1→CP2 순차 의존, 문서는 1회 편집이라 분할 이득 없음.

## 확인 필요
1. 캡션 위치: 카드 내부 vs 카드 바로 아래.
2. §5(c) 실시간 첫 응답 전 로딩 상태를 useRealtimeTrainCongestion이 노출하도록 할지(현재 Firestore loading만 반영).
3. 정보 없음 막대는 전체 높이 회색(semantic.lineNormal) — 시안의 회색 막대 높이와 다르면 조정.
4. StationDetailScreen에는 비지원/키 없음 화면 통합 테스트를 새로 추가하지 않음(TrainSelection 쪽 통합 + 카드 단위로 커버).
5. 렌더 캡처 재시도: 하니스 fixture를 Metro가 읽을 수 있는 경로에 두고 `--clear`로 기동.
