판정: PASS

# REPORT r2 — sec-design-refresh: 소셜 로그인 브랜드 로고 추가분 읽기 전용 보안 리뷰

- 대상: `git diff 20ef1702..ef9e31ff -- src` (커밋 4c92cde3, d5d48117, 머지 ef9e31ff). 브랜치 `design/refresh-20261129` @ ef9e31ff, detached worktree.
- 변경 파일(src): `src/components/auth/BrandLogos.tsx`(신규 52줄), `src/components/auth/SocialButton.tsx`(+16/-2), `src/components/auth/__tests__/SocialButton.test.tsx`(+12). 그 밖의 변경은 `dev/active/dr-fix4/{PROGRESS,REPORT}.md` 문서 2개뿐.
- 모드: 읽기 전용 정적 리뷰. 대상 코드는 실행하지 않았음(tsc·jest·앱 실행 없음). 외부 호출 없음. push 없음.
- 결론: 신뢰 경계를 넘는 변경은 0건입니다(확인됨). 추가된 것은 정적 SVG 장식과 그 장식을 스크린리더에서 숨기는 래퍼 View뿐입니다. 버튼의 동작·접근성 속성은 r1(20ef1702)과 한 글자도 다르지 않습니다.

## Risk Severity

| 구분 | 건수 |
|---|---|
| Critical / High / Medium / Low | 0 / 0 / 0 / 0 |
| 비차단 메모 (비보안) | 1 |

## Identified Vulnerabilities

없음 — 확인됨. 확인 항목별 결과는 아래와 같습니다.

### 1. SocialButton 동작·접근성 속성이 r1과 동일 — 확인됨
- 근거: `git diff 20ef1702..ef9e31ff -- src/components/auth/SocialButton.tsx`에서 `onPress|disabled|accessibility|label|activeOpacity`가 들어간 `-` 줄은 0개입니다. `+` 줄은 주석 1줄과 로고 래퍼의 `accessibilityElementsHidden` 1줄뿐입니다.
- r1(20ef1702) :76-83 → r2(ef9e31ff) :81-88로 줄 번호만 5줄 밀렸고 내용은 같습니다:
  - :81 `onPress={onPress}`, :82 `disabled={isDisabled}` (:46 `isDisabled = loading || disabled` 그대로)
  - :84 `accessible`, :85 `accessibilityRole="button"`, :86 `accessibilityLabel={label}`, :87 `accessibilityState={{ disabled: isDisabled }}`, :88 `activeOpacity={0.85}`
  - :99-101 `<Text …>{label}</Text>` 그대로. Props 인터페이스(:22-29)도 바뀌지 않았습니다.
- 호출부 `src/screens/auth/AuthScreen.tsx:303-318`(google·kakao)은 이번 diff에 없습니다. `handleGoogleLogin`·`handleKakaoLogin`·`loading`·`disabled` 연결은 r1과 같습니다.

### 2. 로고는 정적 SVG만 사용, 새 의존성·네트워크 호출 없음 — 확인됨
- `BrandLogos.tsx`는 `react-native-svg`의 `Svg`·`Path`만 씁니다. `d`는 하드코딩된 path 리터럴(Google 4개, Kakao 1개)이고 `fill`은 모듈 상수(`GOOGLE_BRAND_COLORS`, `KAKAO_SYMBOL_COLOR`)입니다. 받는 prop은 `size?: number` 하나이고, 호출부는 상수 `LOGO_SIZE = 20`(SocialButton.tsx:18)만 넘깁니다.
- 추가된 줄에서 `https?://|uri|xlink|href|Image|fetch|Linking|eval|dangerously|require(|import(`를 grep한 결과 0건입니다. 템플릿 보간 `${…}` 2건은 모두 testID(`social-logo-${provider}`)이고, `provider`는 `'apple'|'google'|'kakao'` 유니온 타입입니다.
- `git diff 20ef1702..ef9e31ff -- package.json package-lock.json` 출력이 비어 있습니다. `react-native-svg`(15.15.3)와 `lucide-react-native`(^1.77.0)는 r1 시점에도 이미 선언돼 있었고 `LoginHero.tsx`·`FaceIDButton.tsx` 등에서 이미 쓰고 있었습니다.
- Apple 분기의 `Apple` 아이콘은 lucide 로컬 컴포넌트입니다. 원격 리소스가 없고, `color/fill={v.fg}`는 테마 토큰입니다.

### 3. 로고 숨김이 버튼 라벨 읽기를 방해하지 않음 — 확인됨(정적), 런타임 미검증
- 래퍼 View(SocialButton.tsx:90-98)에 iOS용 `accessibilityElementsHidden`, Android용 `importantForAccessibility="no-hide-descendants"`가 붙어 있습니다. 숨겨지는 범위는 로고 서브트리뿐입니다.
- 이 래퍼는 버튼 노드(`TouchableOpacity`, :84 `accessible`)의 자식입니다. 버튼은 :86에 명시적인 `accessibilityLabel={label}`을 갖고 있어서, 스크린리더는 자식을 합쳐 읽지 않고 이 라벨을 읽습니다. Text 형제 노드(:99)도 숨김 범위 밖입니다.
- 테스트(SocialButton.test.tsx +12줄)는 세 provider 모두 래퍼에 두 숨김 prop이 붙는지 확인합니다. 라벨·role을 확인하는 기존 테스트(`exposes accessibilityRole=button + accessibilityLabel`)도 그대로 남아 있습니다. 단, 브리프 제약 때문에 jest와 실기기 VoiceOver·TalkBack은 실행하지 않았습니다.

### 4. 인증 서비스·핸들러·otpInput 변경 없음 — 확인됨
- `git diff --name-only 20ef1702..ef9e31ff` 결과는 위 5개 파일이 전부입니다. `git diff 20ef1702..ef9e31ff -- src/services src/screens package.json package-lock.json functions | wc -l` 결과는 0입니다. 인증 서비스, AuthScreen 핸들러, SignupStep1Screen의 OTP 입력은 모두 변경되지 않았습니다.

## Security Remediation

해당 없음 — 수정이 필요한 발견이 없습니다.

## Additional Recommendations (비차단·비보안)

- N1 (UX/브랜드, 보안 아님): `SocialButton`의 `provider === 'apple'` 분기(:97)는 lucide `Apple` 아이콘(과일 모양)을 그립니다. Apple 브랜드 로고가 아닙니다. 지금 AuthScreen은 Apple 로그인에 네이티브 `AppleSignInButton`(:297)을 쓰고 SocialButton은 google·kakao에만 쓰므로, 이 분기는 화면에 나오지 않습니다. 나중에 `provider="apple"`로 SocialButton을 쓰게 되면 Apple HIG 위반이 되니 피해야 합니다.

## 사용 스킬
- `security-audit`(가이드 모드): 신뢰 경계 기준으로 4개 확인 항목을 점검했고, 경계를 넘는 후보는 0건이었습니다. 전체 6단계 감사는 브리프 범위 밖이라 진행하지 않았습니다.

## 범위 밖·미검증
- 대상 코드 실행(tsc·jest·앱 렌더·VoiceOver/TalkBack 실측): 브리프가 금지했습니다. 3번의 런타임 동작은 정적 근거로만 판단했습니다.
- `dev/active/dr-fix4/*.md`: 문서 파일이라 보안 판단 대상이 아닙니다.
- r1에서 본 나머지 auth 파일: 이번 diff에서 바뀌지 않았으므로 r1(PASS_WITH_NOTES) 결론을 그대로 이어받습니다.

## 검증 / 위험·영향 범위 / 되돌리는 법
- 검증: `git diff 20ef1702..ef9e31ff -- src` 전문 읽기, `git diff --stat/--name-only`, `git show ef9e31ff:src/components/auth/SocialButton.tsx` 전체와 `git show 20ef1702:…` 속성 grep 대조, 추가 줄 위험 패턴 grep(0건), package.json·lockfile·services·screens·functions diff(0줄), AuthScreen 호출부 확인을 실행했습니다. tsc·jest·앱 실행은 하지 않았습니다(브리프 제약).
- 위험·영향 범위: 이번 run은 이 REPORT.md 1개만 추가합니다. 코드·설정 변경은 없습니다. 판정이 틀렸다면 영향 범위는 소셜 로그인 버튼 2개(google·kakao)의 스크린리더 라벨이며, 인증 흐름에는 영향이 없습니다.
- 되돌리는 법: 이 REPORT 커밋(`docs(security): social logo review r2`)을 `git revert <SHA>`로 되돌립니다. 대상 로고 변경 자체를 되돌리려면 `git revert -m 1 ef9e31ff`를 씁니다(영환님 판단 사항).
