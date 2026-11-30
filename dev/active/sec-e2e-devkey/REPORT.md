# sec-e2e-devkey — Security 관점 검토

판정: **PASS** (결함 P1/P2 없음, P3 2건은 정보성)
범위: `git diff ac48bc85..HEAD -- .github/workflows/e2e-tests.yml` + e2e-tests.yml 전체 + 타 워크플로 키 참조 grep. 읽기 전용.

## Risk Severity
Low. 변경은 신뢰 경계를 넓히지 않고 오히려 좁힌다(운영 키 → 개발 전용 키).

## Identified Vulnerabilities
- 결함 없음 (확인됨).
- [P3] e2e-tests.yml:68 — 키가 EXPO_PUBLIC_* 로 APK JS 번들에 inline(`strings`로 추출 가능). 이는 설계상 불가피하며 기존 운영 키와 동일한 노출 방식. 다만 APK는 upload-artifact 대상이 아니다(artifact path = e2e/reports, screenshots, logs 만, :281-283) → 번들 경로로 유출되지 않음. 개발 키 한도 소진·재발급 비용만 남으므로 운영 키 대비 노출 범위는 같거나 좁음(확인됨). 권고: 향후 artifact path 에 android/ 를 추가하지 말 것.
- [P3] e2e/logs·reports 에 앱 URL 로깅 여부 — Seoul API 는 키가 URL path 에 들어간다. src/services/api 에서 URL/키를 console 로 찍는 줄은 없음(grep: 키 부재 경고문만, 값 미출력). Appium 로그(`e2e/logs/`, wdio.shared.conf.ts:41)가 네트워크 URL을 담을지는 needs_validation. 설사 담겨도 개발 키라 영향은 개발 키 한도에 국한.

## 점검 결과 (브리프 항목별)
1. secret 노출 경로 — echo/로그 단계: `cat ~/.gradle/gradle.properties`(:201)는 JVM 옵션만 출력. Validate 단계(:133)는 변수명만 출력. google-services.json 합성(:147)은 Firebase 값을 파일로 쓰나 artifact 대상 아님(루트 파일, path 목록에 없음). `pull_request_target` 없음. 트리거는 schedule/workflow_dispatch 뿐이라 포크 PR이 secret에 접근할 수 없음. permissions: contents read, checkout persist-credentials:false, 액션 전부 SHA 고정. (확인됨)
2. 노출 범위 — 위 P3 참조: 동일 이하.
3. 폴백 차단 — 이 job env 에 운영 키(`secrets.EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY[_2/_3]`) 참조가 0건(grep: e2e-tests.yml 내 운영 secret 참조 없음; 남은 참조는 preview-ota.yml 만). apiKeyManager.ts:383-385 는 process.env 에서 읽으며 _2/_3 은 빈 값(undefined)이므로 개발 키 1개만 사용 → 우발적 운영 키 폴백 불가(확인됨). 같은 러너 환경에 운영 키 env 가 주입될 경로도 없음(job env 가 유일 출처). DATA_PORTAL 키는 이번 변경 범위 밖(기존 그대로).
4. 부가: SEOUL_SUBWAY_API_KEY_DEV 가 비면 Validate 단계가 EXPO_PUBLIC_SEOUL_SUBWAY_API_KEY 로 실패(fail-closed, :131-133).

## Security Remediation
불필요. 

## Additional Recommendations
- repo secret 이 아닌 Environment secret 으로 승격해 schedule/dispatch 접근자를 제한하면 더 좋음(선택).
- 개발 키는 서울 열린데이터광장에서 별도 발급·일 1,000회 한도를 운영 키와 분리 유지.

사용 스킬: security-audit(가이드 모드 — 미호출, 변경이 3줄이라 직접 소스 검토로 대체), github-actions-supply-chain-hardening(체크리스트 기준 수동 적용: SHA 핀·permissions·pull_request_target·persist-credentials 확인, 결함 없음).
범위 밖·미검증: 실제 CI 실행·APK 내부 문자열 추출·Appium 로그 내용(needs_validation), GitHub secret 실제 등록 값/Environment 설정.

검증: `cat -n e2e-tests.yml`, `git diff ac48bc85..HEAD -- e2e-tests.yml`, `grep SEOUL_SUBWAY_API_KEY .github/workflows`, src/services/api grep 수행. 워크플로 실행·YAML 파싱은 QA 레인 소관으로 미수행.
위험·영향 범위: 이 REPORT 는 문서 1건뿐. 검토 대상 변경이 틀렸다면 e2e 앱 번들이 빈 키로 빌드되어 Validate 단계에서 실패(fail-closed)할 뿐 운영에는 영향 없음.
되돌리는 법: 이 리포트 커밋 revert (`git revert <sha>`) 또는 파일 삭제.
