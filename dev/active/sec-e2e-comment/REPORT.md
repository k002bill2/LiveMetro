# REPORT — sec-e2e-comment (e2e-tests.yml 주석 정정 보안 확인)

## 판정: CONDITIONAL PASS (P1·P2 없음, P3 1건 — 주석 문구 오류)

## Risk Severity
Low. 실행 의미 변화 0, 시크릿 값 노출 0. 남은 건 주석 사실 오류 1건.

## Identified Vulnerabilities
- [P3] .github/workflows/e2e-tests.yml:128-129 — 주석 "preview-ota.yml 은 운영 키+_2/_3 이라 필수 키 목록이 같지 않다"
  - 근거: preview-ota.yml:138-146 의 필수 검증 목록은 FIREBASE 6종 + EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY + EXPO_PUBLIC_DATA_PORTAL_API_KEY + GOOGLE_WEB_CLIENT_ID 로, e2e-tests.yml:134-137 과 **변수명 기준 동일**하다(_2/_3 는 양쪽 다 미검사). 다른 것은 값의 출처 secret(e2e=SEOUL_SUBWAY_API_KEY_DEV)뿐.
  - 영향: 보안 영향 없음. 유지보수자가 "목록이 다르다"고 오해할 수 있음(이전 주석 "동일 정책"이 오히려 맞았음).
  - 권고: "필수 검사 키 목록은 preview-ota.yml 과 변수명이 같고, 서울 실시간 키의 secret 출처만 다르다(_2/_3 는 e2e 미주입)"로 교체. 주석만 수정.

## 확인 결과 (BRIEF 항목별, 확인됨)
1. 주석 전용 여부: `git diff --stat eb6f37ba..HEAD` = 1파일 +10/-2. 변경 hunk 3개 모두 `#` 줄. 주석 줄 제거 후 비교는 줄 수 211 vs 212 로 끝 빈 줄 1개 차이만(`git show` 출력 말미 개행 처리 차이, 내용 차 아님). 구조 비교: Ruby `YAML.safe_load`로 eb6f37ba 판과 현재 판 비교 → **EQUAL true**. (python3 -c 는 훅이 차단, python 스크립트는 PyYAML 미설치 → Ruby로 대체. 현재 파일 파싱도 성공.)
2. 공개 저장소 노출: 새 주석에 secret 값·키 조각·내부 식별자 없음. 등장하는 것은 secret **이름**(SEOUL_SUBWAY_API_KEY_DEV, EXPO_PUBLIC_*)과 파일명뿐 — 허용 범위.
3. 사실 대조:
   - e2e 서울 실시간 키 = `secrets.SEOUL_SUBWAY_API_KEY_DEV` 단일, _2/_3 주입 없음 (e2e-tests.yml:70-71, 69-70 주석) ✔
   - preview-ota = EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY + _2 + _3 (preview-ota.yml:95-97) ✔
   - DATA_PORTAL(+_2) 매핑 양쪽 동일 (e2e:72-73 / preview-ota:98-99) ✔, Firebase 동일 매핑은 이번 diff 범위 밖 기존 주장
   - google-services.json 합성 → prebuild 가 android/app/ 로 복사 (e2e:142-150 및 144행 주석, android/ 는 CI에서 생성 :185) ✔
   - artifact: upload-artifact 는 1곳(:282), path = e2e/reports/, e2e/screenshots/, e2e/logs/ 만. android/ 미포함 ✔ (다른 path: 블록 4곳은 cache)
   - 주석 속 "시크릿 값 유출" 표현은 다소 강함: EXPO_PUBLIC_*·Firebase 클라이언트 키는 앱 번들에 원래 들어가는 값이나, 합성 JSON/APK 는 CI secret 에서 파생된 값이므로 artifact 금지 방침 자체는 타당(P3 아님, 정보).

## Security Remediation
위 P3 주석 1줄 교체 외 불필요. 이 레인은 읽기 전용이라 수정하지 않음.

## Additional Recommendations
- 없음(범위 외 확장 금지). 참고: permissions contents: read 최소 권한 이미 적용, upload-artifact SHA 핀 확인.

## 검증
`git diff eb6f37ba..HEAD -- .github/workflows/e2e-tests.yml`, `git diff --stat`, Ruby YAML safe_load 전후 == 비교(true), grep 로 키 매핑·artifact path·android/ 참조 확인, preview-ota.yml 138-146 필수 목록 대조. 미검증: 실제 CI 실행, GitHub secret 실값, 저장소 공개 여부.

## 위험·영향 범위
주석 전용 변경이라 워크플로 동작 영향 없음. 오류 시 영향은 문서(오해)에 한정.

## 되돌리는 법
`git revert f619362b` (주석 커밋). 이 REPORT 는 `git revert` 대상 커밋 SHA 로 별도 되돌림.

사용 스킬: github-actions-supply-chain-hardening 관점(SHA 핀·권한·artifact 유출) 수동 적용, 스킬 직접 로드는 안 함 — 주석 전용 소규모 검토라 생략. security-audit 는 가이드 모드 기준으로 갈음.
범위 밖·미검증: 워크플로 실행, 다른 파일, secret 실값, 저장소 공개 여부.
