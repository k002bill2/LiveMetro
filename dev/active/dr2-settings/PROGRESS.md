# PROGRESS — dr2-settings (영역 4)

## N (최우선)
- [x] 22 FeedbackScreen <Switch> trackColor (main)
- [x] 29 SettingToggle 부제 hangul-word (main)

## 22 의견 보내기 (main) — FeedbackScreen.tsx
- [x] 칩 h36·0 14·13/600
- [x] sectionTitle 13/700 labelAlt
- [x] 메타 줄 iOS 표기·이메일 우측 12/500
- [x] 미선택 별 회색 채움 / Info→FileText / 비활성 CTA 글자색(다크)

## 26 설정 (main) — SettingsScreen.tsx
- [x] 앱 정보 값 v1.0.0 (chevron 미추가: onPress no-op → 이동 착시)
- [x] 하단 캡션 LiveMetro 1.0.0

## 27/29 출퇴근·알림시간 (sub-B)
- [x] 27 TimePickerCard 좌우 20
- [x] 27 CommuteSettings 요일 섹션 상단 24
- [x] 27 iconTint primary/violet
- [x] 27 SettingPicker 아이콘 r10·값 우측
- [x] 27/29 HeaderSaveLabel 우측 ≈33→20
- [x] 27 SettingPicker 부제 문구 — 제외: 기존 부제·동작 없음(사실 주장)
- [x] 29 퇴근 배지 neutral
- [x] 29 NotificationTimeline 일반 구간 토큰·gap2·h36 r10
- [x] 29 TimeFieldBox 읽기 전용 배경

## 30/33/34/36/37/38 (sub-C)
- [x] 30 Smartphone→Vibrate
- [x] 33 국기→KO/EN 코드 칩
- [x] 33 「N개 언어」 hint 완료 / 「앱 표시 언어」 i18n 요청
- [x] 34 ThemeModePreviewCard 링 라디오
- [x] 34 AccentColorSwatches 선택 링
- [x] 34 ThemeSettings 보라 iconTint, Aperture→RefreshCw
- [x] 36 Help 검색창 ScrollView 첫 요소
- [x] 37/38 Legal note Mail 아이콘·gap 8
- [x] 37/38 「앱 내 도움말」 링크 → navigate('Help') (Help 라우트 존재 시)

## 06/08/12/13 인증·온보딩 (sub-A)
- [x] 06 AuthScreen 「처음이신가요? 회원가입」 — 제외: AuthScreen에 SignupStep1 핸들러 없음
- [x] 08 SignupStep2 onBack — 제외: 로그인 후 스택 첫 화면이라 no-op·기존 불변식 충돌
- [x] 08 「비밀번호가 일치해요.」·CTA 완료 / 「로그인」 링크 제외(로그인 라우트 없음)
- [x] 12 CommuteRoute 슬롯 아이콘 타일·배지 행·요약/bar
- [x] 13 STEP 라벨(실제 단계 번호)

## 제외 (Jarvis 결정)
- [x] 35 위치 카드 푸터 — 제외(Jarvis 결정)
- [x] 09 SignupStep3 뒤로 — 제외(Jarvis 결정)
- [x] 33 자동·번역·6개 언어·헤더 저장 / 36 카카오톡 등 B — 제외(Jarvis 결정)

## 마무리
- [x] 서브에이전트 결과 통합(cherry-pick)
- [x] 게이트 tsc/eslint/jest/typography
- [x] REPORT 최종화
