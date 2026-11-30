# REPORT — QA: e2e 워크플로 개발 키 전환 (ci/e2e-dev-seoul-key @ 9d438353)

판정: **PASS** (P1·P2 결함 0, P3 2건 — 주석 드리프트)

## 수용 기준표
| # | 기준 (BRIEF QA 관점) | 결과 | 증거 |
|---|---|---|---|
| 1 | 새 secret 값이 비면 `Validate required secrets`가 명확히 실패 | PASS | 검증 루프(e2e-tests.yml:127-135)는 env 변수명 `EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY`를 `${!v}`로 간접 참조. job env:68이 이 이름에 `secrets.SEOUL_SUBWAY_API_KEY_DEV`를 매핑. 같은 루프를 로컬 bash로 재현: 빈 값 → `::error::required secret EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY is empty` exit 1 / 값 있음 → exit 0 / unset → exit 1. (GitHub Actions에서 미등록 secret은 빈 문자열로 치환되므로 빈 값 케이스에 해당) |
| 2 | 키 매니저가 `_2/_3` 부재를 정상 처리 | PASS (코드 판독 + 관련 테스트 통과) | `src/services/api/apiKeyManager.ts:382-386` — 세 env를 배열로 모아 `.filter((key): key is string => !!key)` → undefined·빈 문자열 제거, 키 1개 매니저 생성. `npx jest src/services/api/__tests__/apiKeyManager --watchman=false` → 2 suites / 19 tests passed. 단, createSeoulApiKeyManager를 "_2/_3 부재" 조건으로 직접 검사하는 테스트는 없음(필터 한 줄이라 판독으로 갈음, L2) |
| 3 | YAML 파싱 | PASS | `ruby -ryaml -e 'YAML.load_file(".github/workflows/e2e-tests.yml")'` → OK (exit 0) |
| 4 | 다른 워크플로 무변경 | PASS | `git diff --stat ac48bc85..HEAD` → e2e-tests.yml(3+/3-) + dev/active/ci-e2e-devkey/REPORT.md 뿐. `git diff --name-only ac48bc85..HEAD -- .github` → e2e-tests.yml 1개. preview-ota.yml:95-97은 운영 secret(KEY/_2/_3) 그대로 |
| 5 | 트리거별 secret 접근성 (포크 PR 동작이 기존과 같은지) | PASS / 해당 없음 | 이 워크플로에는 `pull_request` 트리거가 **없다**(base ac48bc85·HEAD 모두 `on: schedule + workflow_dispatch`만, `grep pull_request` 0건). 두 트리거 모두 기본 브랜치 컨텍스트에서 repo secret 접근 가능. 포크 PR 실패 시나리오 자체가 존재하지 않음 → 기존과 동일 |

## 결함
- [P3] .github/workflows/e2e-tests.yml:57 — 현상: 주석 "(매핑은 preview-ota.yml과 동일)"이 이제 사실이 아님 / 근거: e2e:68은 `SEOUL_SUBWAY_API_KEY_DEV`, preview-ota:95-97은 운영 키 3개 / 영향: 다음 수정자가 두 파일을 다시 맞추려다 운영 키로 되돌릴 수 있음 / 권고: "서울 실시간 키만 개발 전용(아래 주석 참조), 나머지는 동일"로 수정.
- [P3] .github/workflows/e2e-tests.yml:124 — 현상: "_2/_3 폴백 키는 선택이므로 검사하지 않는다 (preview-ota.yml 과 동일 정책)" — e2e에는 이제 _2/_3 자체가 없음 / 근거: diff에서 SEOUL _2/_3 줄 삭제(DATA_PORTAL_2는 남아 있어 문장이 완전히 틀리진 않음) / 영향: 혼동 / 권고: "DATA_PORTAL_2 등 선택 키는 검사하지 않는다"로 범위 명시.

## 참고 (결함 아님)
- 운영 키 우발 폴백: e2e job env에 `EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY_2/_3`이 없으므로 Metro inline 시 undefined → 필터 제거 → 키 매니저는 DEV 키 1개만 보유. 운영 키 혼입 경로 없음(e2e/·app.config.ts·eas.json에 SEOUL 키 참조 0건, grep 확인).
- 키 1개라 DEV 키 일일 한도(ERROR-337) 소진 시 e2e 실시간 도착 호출은 0이 됨 — 의도된 트레이드오프(운영 앱 보호). e2e spec이 실시간 도착 값에 의존한다면 그날 run은 실패/빈 상태가 될 수 있음.

## 검증
- 실행: `ruby -ryaml` 파싱(OK), `git diff --stat / --name-only ac48bc85..HEAD`, Validate 루프 로컬 bash 재현(빈/설정/unset 3케이스), `npx jest src/services/api/__tests__/apiKeyManager --watchman=false`(19/19 PASS), `grep` 트리거·키 참조.
- 미검증: 실제 GitHub Actions 실행(secret 주입·DEV 키로 서울 API 호출 성공) — push 전이라 불가, QA 레인은 remote 쓰기 금지. `gh secret list`는 이 세션에서 결과 없음(샌드박스 네트워크) → `SEOUL_SUBWAY_API_KEY_DEV` 등록 여부는 BRIEF 진술에 의존. DEV 키 값의 유효성(INFO-100 여부) 미확인.

## 위험·영향 범위
변경은 e2e-tests.yml(schedule·dispatch) job env 1줄. 틀렸을 경우: DEV secret 미등록/오타면 Validate 단계에서 즉시 실패(조용한 실패 아님). DEV 키가 무효면 빌드는 통과하고 앱 런타임 호출만 실패 → e2e spec 실패로 드러남. 운영 앱·preview OTA 영향 없음.

## 되돌리는 법
해당 없음(QA는 이 REPORT만 추가). 검토 대상 변경 자체는 `git revert 9d438353`.

## 사용 스킬
- principle-prove-it-works (Read) → 각 PASS에 실행 명령/출력 첨부 확인.
- mobile-service-qa·verification: 불필요 — 앱 실행·디바이스 검사가 아닌 CI 설정 검토.
