등급: L (실행 tier Q) · 위험 등급: 높음 · 독립 QA (코드 리뷰 + 보안 관점, 읽기 전용)
# QA BRIEF — #378 SMS User Consent 독립 검토

대상: `feat/378-sms-user-consent` (`383d48f` 모듈, `ab64cc1` 화면·JS, `6461a39` REPORT), 기준 main `0f233ca`. 개발 보고 `dev/active/feat-378-sms-consent/REPORT.md`.
이미 확인된 것(재실행 불필요): Jarvis 게이트 tsc 0 · eslint 0 · jest 6930 passed · merge-tree OK. 에뮬레이터 실측(별도 레인) ① 허용→6칸 482913·자동 제출 없음, ② Firebase 문구, ③ 거부→수동 입력, ⑥ 이탈 후 미수신, ⑦ API 34 크래시 0 — PASS. 관찰: 리시버 1회성이라 같은 OTP 세션에서 거부 후 두 번째 SMS는 동의 창이 안 뜸(재전송 시 재시작).
**에뮬레이터·adb·Metro·gradle·prebuild 사용 금지**(다른 레인 사용 중). 정적 분석 + jest만.

## 검토 항목
1. **보안** (security-audit 가이드 관점)
   - 수신자 등록: `RECEIVER_EXPORTED` + `SmsRetriever.SEND_PERMISSION` — 다른 앱이 위조 `SMS_RETRIEVED_ACTION`을 보내 동의 창 대신 임의 Intent를 띄우거나 가짜 메시지를 주입할 수 있는지. SEND_PERMISSION이 signature 권한인지(Play 서비스 문서/AAR 근거).
   - 동의 Intent 검증(`resolveActivity` 패키지 == `com.google.android.gms`, URI grant 플래그 제거) — 우회 가능성(예: 동일 패키지명 사칭은 서명 때문에 불가한지), `<queries>` 필요성.
   - PII: SMS 원문이 네이티브 로그·JS 로그·Sentry/Crashlytics breadcrumb·에러 메시지로 새는 경로(`onError` code 문자열 포함). `extractOtpCode` 결과 외 원문 보관 여부.
   - OnActivityResult `REQUEST_CODE` 37801 충돌 가능성(다른 모듈 requestCode 검색).
2. **수명주기·동시성**: 모듈이 앱 전역 싱글턴인지, 화면 2개 이상 동시 사용·빠른 start/stop 반복·Activity 재생성(회전·다크모드 전환) 시 receiver 누수·이중 등록, `receiverContext`=applicationContext 사용의 적절성, `OnDestroy` 해제. `startSmsUserConsent` 실패 리스너와 경쟁.
3. **OTA 호환**: 이 모듈이 없는 1.2.0 바이너리에서 JS 경로가 정말 no-op인지(`requireOptionalNativeModule` 동작 근거 파일:줄, `expo-modules-core` 버전), 이벤트 구독 API(`addListener`)가 SDK 55 Expo 모듈에서 맞는 방식인지(`EventEmitter`/`NativeModule.addListener` 근거).
4. **UX 판단**: (a) 1회성 리시버 + 거부 후 재수신 불가 — 거부/타임아웃 후 자동 재시작해야 하는지 권고(무한 프롬프트 위험과 비교). (b) 입력 중 덮어쓰기, verifying 중 무시. (c) 마지막 칸 포커스 + 키보드. (d) 5분 타임아웃 vs 앱 OTP 타이머(`OTP_TIMEOUT_SECONDS`).
5. **테스트 품질**: 화면 통합 테스트가 동작을 단언하는지, 뮤턴트 2개 이상(예: `if (verifying) return` 제거, Platform 가드 제거, 재전송 시 sessionKey 미증가)을 gitignored 복사본(`dev/active/qa-378/mut/`, 끝나면 삭제) 또는 적용·원복으로 검증. `extractOtpCode` 경계(7자리, 하이픈 전화번호, 날짜, 두 코드 공존 시 첫 매치의 타당성).

## 규칙·산출
- 코드 수정 금지(뮤턴트는 원복, 최종 `git status --short`는 REPORT 외 없음). /tmp·저장소 밖 쓰기 금지, push 금지.
- `dev/active/qa-378/REPORT.md` 커밋(`git add -f`, `docs(qa): independent QA for #378`). 판정 PASS / 조건부 PASS / FAIL, 결함 P1–P3 + 재현 + 파일:줄. `사용 스킬:`, `검증 / 위험·영향 범위 / 되돌리는 법`. REPORT 초안 먼저.

서브에이전트 분할: 허용 — 보안(1) / 수명주기·OTA(2·3) / 테스트(5) 읽기 전용 서브에이전트 최대 3개 병렬, 뮤턴트 적용은 메인 에이전트만 순차로.
