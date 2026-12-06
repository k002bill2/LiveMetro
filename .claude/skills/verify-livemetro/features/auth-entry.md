# 인증 진입 — Auth 랜딩·이메일 로그인·둘러보기

신규 설치(로그인 세션 없음) 첫 화면. 「출퇴근, 1초도 낭비 없이.」 히어로, 「이메일로 로그인」, 간편 로그인(Apple·Google·카카오), 「로그인 없이 둘러보기」가 있다. 이메일 로그인 화면에서는 이메일·비밀번호 입력과 회원가입 진입이 가능하다.

## Sub-features

- `auth-landing` 히어로(`auth-hero`)·`email-cta`·`browse-cta`(라벨 「로그인 없이 둘러보기」)·`social-google`·`social-kakao`·`social-apple` 표시 — 미증명.
- `email-login` `email-cta` → `email-input`(라벨 「이메일 입력」)·`password-input`·`submit-button`, 뒤로 `email-login-back` — 미증명.
- `browse-entry` 둘러보기 → 익명 로그인 → `signup-step3-cta` → `welcome-cta` → `onb-header-skip` → 홈 — 미증명(운영 쓰기).

## How to get to it (user POV)

- 앱 신규 설치 후 첫 실행, 또는 설정 → 로그아웃 후.

## Driving it with drive.sh

Preconditions:

- 로그인 세션이 **없는** 앱 상태. 대상 시뮬레이터는 실사용자 세션이 있어 이 전제를 만들 수 없다(로그아웃·앱 삭제 = 사용자 세션 파괴). 2026-12-06 레인에서는 BLOCKED.

- **BLOCKED.** 전용 spec 없음. 세션 없는 별도 시뮬레이터가 승인되면 `e2e/page-objects/auth/auth-landing.page.ts`(`waitForScreen`, `hero`, `emailCta`, `browseCta`, 소셜 3종)를 import 하는 `scripts/specs/auth-landing.spec.ts` 를 만들고, `drive.sh auth-landing` 으로 실행한다. 기존 `e2e/specs/auth/login.spec.ts` 「첫 화면 렌더」가 같은 단언을 쓴다(CI 는 Android 에서만 실행).

## Gotchas

- 「로그인 없이 둘러보기」는 `signInAnonymously` 로 운영 Firebase 에 Auth 사용자를 만들고 `users/{uid}` 를 쓴다(`AuthContext.tsx`). 이어서 푸시 토큰(`pushTokens/{uid}`)도 쓸 수 있다 — 사람 승인 없이는 실행하지 않는다.
- 이메일 로그인 제출·비밀번호 재설정·회원가입 OTP 요청은 운영 Firebase Auth/SMS 를 호출한다.
- iOS 에서 Apple 버튼은 늦게 마운트된다(`login.spec.ts` 는 10초 대기).
- 로그인 세션은 앱 데이터 컨테이너에 남는다. `simctl install` 덮어쓰기는 세션을 유지하고, `simctl uninstall`·`erase` 는 지운다.
