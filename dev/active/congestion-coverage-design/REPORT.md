판정: DONE

# congestion-coverage-design REPORT

## 변경
- 신규(문서·캡처만, 제품 코드 변경 0): `SPEC.md`, `REPORT.md`, `captures/{01-current,02-B,03-A-prime,04-train-selection}.png`(캡처는 gitignored, 로컬 worktree에만 존재).
- 방법: 임시 `src/QaTmpCov/`(ArrivalCard·SelectableTrainCard 복사본 + fixture 인라인 하니스) + `index.js` 교체, `CI=1 npx expo start --web --offline --port 19106`(샌드박스 밖), ego-browser CDP 390×844 @2x, `Page.captureScreenshot`. 실 API·.env 미사용.
- 시안은 컴포넌트 복사본의 variant(`emptyMode`)로 그렸고 산곡 실측(7114 없음·7077 막대 [47.78,51.11,63.33,86.67,85.56,38.89,105.56,42.22]·7081 없음) 재현.

## 결과 (SPEC.md 상세)
- 추천 **★ B**: 모든 도착 카드에서 데이터 있는 열차만 막대, 없는 열차는 1줄 캡션 "이 열차는 혼잡도 측정 열차가 아니에요". 화면 합계 +145px(318→463), 없음 카드는 −44px. A′는 높이 불변이나 막대가 계속 숨겨져 "고장" 인식이 남음.
- TrainSelection 선택 카드: 157→114(−43).
선택: ★B(데이터 있는 열차를 가리지 않고 추가 API 호출 없이 "일부만 측정"을 카드가 직접 설명).

## 사용 스킬
- design-spec-handoff 등 디자인 스킬: 미호출 — 하니스 렌더 중심 소규모 시안, 기존 토큰·컴포넌트 재사용(신규 토큰 0)으로 충분하다고 판단.
- ego-browser: `ego-browser skill` 가이드(v2.3.1) 읽고 CDP 캡처에 사용.

상태 커버리지: 데이터 있음/없음/(미지원·오류·로딩=캡션 숨김 규칙으로 SPEC 정의, 미렌더)/첫 카드 강조 렌더. 빈 응답·다크·큰 글자는 미렌더.
렌더 검증: captures/ 4장 @390 (1440/1024/768 해당 없음 — RN 모바일 앱). 자체 점검: 대비는 토큰 값 계산(4.8:1), 터치 대상 변화 없음(캡션은 비인터랙티브).

## 정리 확인
하니스 삭제, `git checkout -- index.js`, Expo 종료(19106 응답 000), ego-browser task finish, `git status --short` 빈 출력(커밋 전).

검증: 캡처 4장 육안 확인 + DOM 높이 실측. 미검증: 다크 테마, 실기기, 매칭 훅 구현(코드 미작성), jest/tsc(제품 코드 무변경이라 미실행; 하니스는 tsc로 구문 확인 후 삭제).
위험·영향 범위: 문서만 추가 — 제품 영향 0. 시안 채택 시 StationDetailScreen 매칭 로직·기존 테스트 문구 단언 수정 필요.
되돌리는 법: `git revert <이 커밋 SHA>` (문서 2개 제거).
