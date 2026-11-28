# REPORT — dr-settings-b (최종)

결론: 33·34·35·36은 디자인 리프레시를 끝내고 커밋했습니다. 37·38은 레이아웃이 설정 A 레인 소유의 공통 컴포넌트에만 있어 이 레인에서는 수정하지 않았습니다. 대신 바로 적용할 수 있는 diff를 아래 「공통 변경 요청」에 넣었습니다.

## 아트보드별 상태
| # | 제목 | 상태 | 커밋 | 비고 |
|---|---|---|---|---|
| 33 | 언어 | 완료 | df654a96 | 그룹 라벨+카드 구성, 36px 칩(플래그 유지), .rd 라디오, 안내 문구를 카드 내부 ft 스트립으로 이동 |
| 34 | 테마 | 완료 | 80919070 | 그룹 라벨(13/700)+카드, 안내 문구 ft 스트립, 강조 색상 현재값을 라벨 우측 힌트로, 스와치를 카드 블록 안에 배치 |
| 35 | 위치 권한 | 완료 | 005b5d76 | 히어로 .card.p, 56px 원형 아이콘, 18/26 타이틀, 목적 행 36px 아이콘·15/22/700, .note 개인정보 링크, 하드코딩 색 토큰화 |
| 36 | 도움말 | 완료 | b2f5d8c4 | .inp 검색, 문의 그리드, Q/A 원형 배지를 텍스트 마커로 변경, 행 아이콘 36px·라벨 15/22/700, 하드코딩 색 토큰화 |
| 37 | 개인정보처리방침 | 부분(차단) | — | src/components/settings/LegalDocumentScreen.tsx(설정 A 레인 소유)가 레이아웃 전부를 가짐. 화면 파일은 props만 넘김 → 공통 변경 요청 |
| 38 | 서비스이용약관 | 부분(차단) | — | 37과 동일 |

선택: ★37/38은 공통 변경 요청으로 처리. 이유: 화면 파일에 약 250줄 레이아웃을 두 벌 복제하면 공유 컴포넌트가 죽은 코드가 되고, A 레인 변경과 충돌합니다.

## 변경 파일
- src/screens/settings/LanguageSettingsScreen.tsx
- src/screens/settings/ThemeSettingsScreen.tsx
- src/screens/settings/LocationPermissionScreen.tsx
- src/screens/settings/HelpScreen.tsx
- dev/active/dr-settings-b/REPORT.md, PROGRESS.md
- (커밋 안 함) dev/active/dr-settings-b/logs/: 게이트 로그, jest.worktree.config.js, LegalDocumentScreen.proposed.txt

## 게이트 (worktree에서 fresh 실행, 로그 경로: dev/active/dr-settings-b/logs/)
| 게이트 | 명령 | 결과 |
|---|---|---|
| tsc | `npx tsc --noEmit -p .` | EXIT=0 |
| eslint | `npx eslint --no-eslintrc -c .eslintrc.js <변경 4개 파일>` | EXIT=0 |
| jest(원래 명령) | `npx jest <6개 화면 테스트> --watchman=false` | EXIT=1. 5개 suite가 `Could not locate module lucide-react-native` 설정 오류로 실행 전에 실패함. 수정하지 않은 Privacy·Terms 테스트도 같은 오류로 실패함 → 환경 문제(기존 실패) |
| jest(worktree 설정) | `npx jest -c dev/active/dr-settings-b/logs/jest.worktree.config.js <6개> --watchman=false` | EXIT=0, 6 suites / 97 tests 통과 |
| lint:typography | `npm run --silent lint:typography` | EXIT=0 |
| 금지 경로 diff | `git diff main --stat -- src/services src/hooks src/models src/navigation src/components src/styles App.tsx` | 비어 있음 |

jest.worktree.config.js는 jest.config.js를 그대로 불러와 `^lucide-react-native$` 매핑만 상위 체크아웃 node_modules로 돌립니다. 원인은 이 중첩 worktree에 node_modules가 없는데, jest.config.js의 lucide 매핑이 `<rootDir>/node_modules`를 직접 가리키기 때문입니다.

## 디자인에만 있는 요소(미구현)
- 33: 상단 「저장」 버튼, 「자동」 섹션(시스템 언어 따르기), 8개 언어 중 일·중·대만·베트남·인니·태국어 6개, 「번역 옵션」 섹션(역명 병기·제보 자동 번역). 언어 칩은 디자인의 「KO/EN」 코드 대신 기존 플래그 이모지를 유지함(새 표기 추가 회피).
- 34: 없음(모든 요소에 실기능 있음). 「현재 적용된 테마」 캡션은 디자인에 없지만 기존 기능이라 유지.
- 35: 「위치 정보 사용 목적」 카드 하단 ft 문구(「위치 정보는 기기 내에서만 처리되며…」)는 새 카피라 미구현. 히어로 아이콘 우하단 체크 배지는 디자인에 없어 제거함(장식 요소).
- 36: 카카오톡 상담 카드(채널 없음 → 기존 이메일·전화 유지), 「그 외」의 공지사항·사용 가이드·고객센터(웹)·버그 신고 행(기존 의견 보내기·개인정보 처리방침 유지).
- 37/38: PDF 다운로드 버튼, 푸터의 「앱 내 도움말」 밑줄 링크(새 내비게이션 동작이 됨).

## 공통 변경 요청
1. **src/components/settings/LegalDocumentScreen.tsx** (설정 A 레인) — 아트보드 37·38 반영
   - 내용: 메타 카드(padding16·gap12, 36px 아이콘 타일, 「버전 N」 15/22/700 + 「최종 개정」 13/18/500, eyebrow 대문자 제거, 인트로 14/22), 목차 그룹 라벨 13/700 비대문자·padding 24/20/8, 목차 행 minHeight48·24px 배지(r8)·제목 14/700·chevron16, 조항 padding 28/20·gap8·「제 N 조」 12/16/700 primary·제목 18/26/700·불릿 15/26/500, 푸터를 .note(bgSubtle, 테두리 없음, mail 아이콘, 13/20)로 변경
   - 이유: Privacy/Terms 화면은 props만 넘기므로 화면 파일에서는 스타일을 바꿀 수 없음
   - 주의: 카피·동작(TOC 스크롤, testID, accessibilityLabel)은 그대로 둠. 이 diff는 tsc·jest를 돌리지 않음. `src/components/settings/__tests__/LegalDocumentScreen.test.tsx`가 스타일 값을 단언하면 함께 갱신해야 함.
   - 적용: `patch -p0 src/components/settings/LegalDocumentScreen.tsx < (아래 diff)` 또는 logs/LegalDocumentScreen.proposed.txt를 덮어쓰기

```diff
--- src/components/settings/LegalDocumentScreen.tsx	2026-11-29 01:48:48
+++ dev/active/dr-settings-b/logs/LegalDocumentScreen.proposed.txt	2026-11-29 02:21:40
@@ -16,7 +16,7 @@
 import { useSemanticTokens } from '@/services/theme';
 import { ScrollView, StyleSheet, Text, TouchableOpacity, View, type LayoutChangeEvent } from 'react-native';
 import { SafeAreaView } from 'react-native-safe-area-context';
-import { ChevronRight, FileText } from 'lucide-react-native';
+import { ChevronRight, FileText, Mail } from 'lucide-react-native';
 import { WANTED_TOKENS, weightToFontFamily, type WantedSemanticTheme } from '@/styles/modernTheme';
 
 /** One numbered article ("제 N 조") of a legal document. */
@@ -75,11 +75,11 @@
         <View style={styles.metaCard} testID="legal-meta-card">
           <View style={styles.metaHeader}>
             <View style={styles.metaIconTile}>
-              <FileText size={20} color={semantic.primaryNormal} strokeWidth={2} />
+              <FileText size={16} color={semantic.primaryNormal} strokeWidth={2} />
             </View>
             <View style={styles.metaHeaderText}>
-              <Text style={styles.metaEyebrow}>버전 {version}</Text>
-              <Text style={styles.metaTitle}>최종 개정 {lastUpdated}</Text>
+              <Text style={styles.metaTitle}>버전 {version}</Text>
+              <Text style={styles.metaSub}>최종 개정 {lastUpdated}</Text>
             </View>
           </View>
           <Text style={styles.metaIntro}>{intro}</Text>
@@ -94,10 +94,7 @@
           {sections.map((section, index) => (
             <TouchableOpacity
               key={section.num}
-              style={[
-                styles.tocRow,
-                index === sections.length - 1 && styles.tocRowLast,
-              ]}
+              style={[styles.tocRow, index > 0 && styles.tocRowDivider]}
               onPress={() => handleTocPress(index)}
               accessibilityRole="button"
               accessibilityLabel={`${section.title} 섹션으로 이동`}
@@ -109,7 +106,7 @@
               <Text style={styles.tocTitle} numberOfLines={1}>
                 {section.title}
               </Text>
-              <ChevronRight size={14} color={semantic.labelAlt} />
+              <ChevronRight size={16} color={semantic.labelAlt} />
             </TouchableOpacity>
           ))}
         </View>
@@ -137,6 +134,9 @@
 
         {/* Contact footer */}
         <View style={styles.footerCard}>
+          <View style={styles.footerIcon}>
+            <Mail size={16} color={semantic.labelAlt} strokeWidth={2} />
+          </View>
           <Text style={styles.footerText}>
             관련 문의는 <Text style={styles.footerEmail}>privacy@livemetro.kr</Text>{' '}
             또는 앱 내 도움말을 통해 보내주세요.
@@ -149,91 +149,48 @@
 
 LegalDocumentScreen.displayName = 'LegalDocumentScreen';
 
-const INTRO_FONT_SIZE = 12;
-const BULLET_FONT_SIZE = 13;
-const FOOTER_FONT_SIZE = 12;
-const SECTION_TITLE_FONT_SIZE = 17;
-
+/* Design artboards 37/38: .card.p meta → .gl 목차 + .card rows(.ix 24px)
+ * → .art sections(28/20, gap 8; 15/26 bullets) → .note footer. */
 const createStyles = (semantic: WantedSemanticTheme) =>
   StyleSheet.create({
-    container: {
-      flex: 1,
-      backgroundColor: semantic.bgSubtlePage,
-    },
-    scrollView: {
-      flex: 1,
-    },
-    content: {
-      paddingBottom: WANTED_TOKENS.spacing.s6 + WANTED_TOKENS.spacing.s2,
-    },
+    container: { flex: 1, backgroundColor: semantic.bgSubtlePage },
+    scrollView: { flex: 1 },
+    content: { paddingBottom: WANTED_TOKENS.spacing.s8 },
     /* Meta card */
     metaCard: {
-      marginTop: WANTED_TOKENS.spacing.s1,
+      marginTop: WANTED_TOKENS.spacing.s2,
       marginHorizontal: WANTED_TOKENS.spacing.s5,
-      paddingVertical: WANTED_TOKENS.spacing.s4,
-      paddingHorizontal: WANTED_TOKENS.spacing.s4 + 2,
+      padding: WANTED_TOKENS.spacing.s4,
+      gap: WANTED_TOKENS.spacing.s3,
       borderRadius: WANTED_TOKENS.radius.r8,
       backgroundColor: semantic.bgBase,
       borderWidth: 1,
       borderColor: semantic.lineSubtle,
     },
-    metaHeader: {
-      flexDirection: 'row',
-      alignItems: 'center',
-      marginBottom: WANTED_TOKENS.spacing.s3,
-    },
+    metaHeader: { flexDirection: 'row', alignItems: 'center', gap: WANTED_TOKENS.spacing.s3 },
     metaIconTile: {
-      width: 40,
-      height: 40,
-      borderRadius: WANTED_TOKENS.radius.r6,
+      width: 36,
+      height: 36,
+      borderRadius: WANTED_TOKENS.radius.r5,
       backgroundColor: semantic.primaryBg,
       justifyContent: 'center',
       alignItems: 'center',
-      marginRight: WANTED_TOKENS.spacing.s3,
     },
-    metaHeaderText: {
-      flex: 1,
-    },
-    metaEyebrow: {
-      fontSize: WANTED_TOKENS.type.caption2.size,
-      fontFamily: weightToFontFamily('800'),
-      color: semantic.labelAlt,
-      letterSpacing: WANTED_TOKENS.type.caption2.size * 0.04,
-      textTransform: 'uppercase',
-    },
-    metaTitle: {
-      fontSize: WANTED_TOKENS.type.label1.size,
-      fontFamily: weightToFontFamily('700'),
-      color: semantic.labelStrong,
-      marginTop: 3,
-    },
-    metaIntro: {
-      fontSize: INTRO_FONT_SIZE,
-      fontFamily: weightToFontFamily('600'),
-      color: semantic.labelNeutral,
-      lineHeight: Math.round(INTRO_FONT_SIZE * 1.55),
-    },
-    /* Group label (목차 eyebrow) */
+    metaHeaderText: { flex: 1, minWidth: 0, gap: 2 },
+    metaTitle: { fontSize: 15, lineHeight: 22, fontFamily: weightToFontFamily('700'), color: semantic.labelStrong },
+    metaSub: { fontSize: 13, lineHeight: 18, fontFamily: weightToFontFamily('500'), color: semantic.labelAlt },
+    metaIntro: { fontSize: 14, lineHeight: 22, fontFamily: weightToFontFamily('500'), color: semantic.labelNeutral },
+    /* Group label (목차) */
     groupLabelRow: {
       flexDirection: 'row',
-      alignItems: 'baseline',
+      alignItems: 'center',
       justifyContent: 'space-between',
-      paddingTop: WANTED_TOKENS.spacing.s5,
+      paddingTop: WANTED_TOKENS.spacing.s6,
       paddingBottom: WANTED_TOKENS.spacing.s2,
-      paddingHorizontal: WANTED_TOKENS.spacing.s6,
+      paddingHorizontal: WANTED_TOKENS.spacing.s5,
     },
-    groupLabel: {
-      fontSize: WANTED_TOKENS.type.caption1.size,
-      fontFamily: weightToFontFamily('800'),
-      color: semantic.labelAlt,
-      letterSpacing: WANTED_TOKENS.type.caption1.size * 0.04,
-      textTransform: 'uppercase',
-    },
-    groupLabelHint: {
-      fontSize: WANTED_TOKENS.type.caption2.size,
-      fontFamily: weightToFontFamily('700'),
-      color: semantic.labelAlt,
-    },
+    groupLabel: { fontSize: 13, lineHeight: 18, fontFamily: weightToFontFamily('700'), color: semantic.labelAlt },
+    groupLabelHint: { fontSize: 13, lineHeight: 18, fontFamily: weightToFontFamily('500'), color: semantic.labelAlt },
     /* Table of contents */
     tocCard: {
       marginHorizontal: WANTED_TOKENS.spacing.s5,
@@ -246,102 +203,56 @@
     tocRow: {
       flexDirection: 'row',
       alignItems: 'center',
-      paddingVertical: WANTED_TOKENS.spacing.s3,
+      gap: WANTED_TOKENS.spacing.s3,
+      minHeight: 48,
+      paddingVertical: 10,
       paddingHorizontal: WANTED_TOKENS.spacing.s4,
-      borderBottomWidth: 1,
-      borderBottomColor: semantic.lineSubtle,
     },
-    tocRowLast: {
-      borderBottomWidth: 0,
-    },
+    tocRowDivider: { borderTopWidth: 1, borderTopColor: semantic.lineSubtle },
     tocBadge: {
-      width: 28,
-      height: 28,
+      width: 24,
+      height: 24,
       borderRadius: WANTED_TOKENS.radius.r4,
       backgroundColor: semantic.bgSubtle,
       justifyContent: 'center',
       alignItems: 'center',
-      marginRight: WANTED_TOKENS.spacing.s3,
     },
     tocBadgeText: {
-      fontSize: WANTED_TOKENS.type.caption1.size,
+      fontSize: 12,
       fontFamily: weightToFontFamily('800'),
       color: semantic.labelNeutral,
       fontVariant: ['tabular-nums'],
     },
-    tocTitle: {
-      flex: 1,
-      fontSize: WANTED_TOKENS.type.label2.size,
-      fontFamily: weightToFontFamily('600'),
-      color: semantic.labelStrong,
-      marginRight: WANTED_TOKENS.spacing.s2,
-    },
+    tocTitle: { flex: 1, fontSize: 14, lineHeight: 22, fontFamily: weightToFontFamily('700'), color: semantic.labelStrong },
     /* Body sections */
-    section: {
-      paddingTop: WANTED_TOKENS.spacing.s6,
-      paddingHorizontal: WANTED_TOKENS.spacing.s5,
-    },
-    sectionEyebrow: {
-      fontSize: WANTED_TOKENS.type.caption2.size,
-      fontFamily: weightToFontFamily('800'),
-      color: semantic.primaryNormal,
-      letterSpacing: WANTED_TOKENS.type.caption2.size * 0.04,
-      textTransform: 'uppercase',
-    },
-    sectionTitle: {
-      fontSize: SECTION_TITLE_FONT_SIZE,
-      fontFamily: weightToFontFamily('800'),
-      color: semantic.labelStrong,
-      marginTop: WANTED_TOKENS.spacing.s1,
-      letterSpacing: SECTION_TITLE_FONT_SIZE * -0.015,
-      lineHeight: Math.round(SECTION_TITLE_FONT_SIZE * 1.3),
-    },
-    sectionBody: {
-      marginTop: WANTED_TOKENS.spacing.s3,
-    },
-    bulletRow: {
-      flexDirection: 'row',
-      alignItems: 'flex-start',
-      marginBottom: WANTED_TOKENS.spacing.s2 + 2,
-    },
+    section: { paddingTop: 28, paddingHorizontal: WANTED_TOKENS.spacing.s5, gap: WANTED_TOKENS.spacing.s2 },
+    sectionEyebrow: { fontSize: 12, lineHeight: 16, fontFamily: weightToFontFamily('700'), color: semantic.primaryNormal },
+    sectionTitle: { fontSize: 18, lineHeight: 26, fontFamily: weightToFontFamily('700'), color: semantic.labelStrong },
+    sectionBody: { marginTop: WANTED_TOKENS.spacing.s1, gap: WANTED_TOKENS.spacing.s2 },
+    bulletRow: { flexDirection: 'row', alignItems: 'flex-start', gap: WANTED_TOKENS.spacing.s2 },
     bulletDot: {
-      marginTop: 7,
+      marginTop: 11,
       width: 4,
       height: 4,
       borderRadius: WANTED_TOKENS.radius.pill,
-      // Handoff: rgba(112,115,124,0.45) — labelDisabled is the closest
-      // semantic token (0.40 alpha, theme-reactive).
-      backgroundColor: semantic.labelDisabled,
-      marginRight: WANTED_TOKENS.spacing.s2 + 2,
+      backgroundColor: semantic.labelNeutral,
     },
-    bulletText: {
-      flex: 1,
-      fontSize: BULLET_FONT_SIZE,
-      fontFamily: weightToFontFamily('500'),
-      color: semantic.labelNeutral,
-      lineHeight: Math.round(BULLET_FONT_SIZE * 1.65),
-    },
-    /* Contact footer */
+    bulletText: { flex: 1, fontSize: 15, lineHeight: 26, fontFamily: weightToFontFamily('500'), color: semantic.labelNeutral },
+    /* Contact footer — design .note */
     footerCard: {
-      marginTop: WANTED_TOKENS.spacing.s6 + WANTED_TOKENS.spacing.s2,
+      flexDirection: 'row',
+      alignItems: 'flex-start',
+      gap: WANTED_TOKENS.spacing.s2,
+      marginVertical: WANTED_TOKENS.spacing.s8,
       marginHorizontal: WANTED_TOKENS.spacing.s5,
-      paddingVertical: WANTED_TOKENS.spacing.s3 + 2,
-      paddingHorizontal: WANTED_TOKENS.spacing.s4,
+      paddingVertical: WANTED_TOKENS.spacing.s3,
+      paddingHorizontal: 14,
       borderRadius: WANTED_TOKENS.radius.r6,
-      backgroundColor: semantic.bgBase,
-      borderWidth: 1,
-      borderColor: semantic.lineSubtle,
+      backgroundColor: semantic.bgSubtle,
     },
-    footerText: {
-      fontSize: FOOTER_FONT_SIZE,
-      fontFamily: weightToFontFamily('600'),
-      color: semantic.labelAlt,
-      lineHeight: Math.round(FOOTER_FONT_SIZE * 1.55),
-    },
-    footerEmail: {
-      color: semantic.primaryNormal,
-      fontFamily: weightToFontFamily('700'),
-    },
+    footerIcon: { marginTop: 2 },
+    footerText: { flex: 1, fontSize: 13, lineHeight: 20, fontFamily: weightToFontFamily('500'), color: semantic.labelAlt },
+    footerEmail: { color: semantic.primaryNormal, fontFamily: weightToFontFamily('700') },
   });
 
 export default LegalDocumentScreen;```

2. (참고) **src/components/settings/SettingSection.tsx** — 디자인 .gl/.card는 그룹 라벨 13/18/700 비대문자·padding 좌우 20, 카드 margin 20이지만 SettingSection은 12/800 대문자·margin 16입니다. 이 레인은 화면 안에서 로컬 라벨+카드로 해결했습니다. 다른 설정 화면도 같은 모양이 필요하면 공통 수정이 낫습니다.
3. (참고) **jest.config.js** — lucide 매핑이 `<rootDir>/node_modules`에 고정돼 있어 중첩 worktree에서 lucide를 mock하는 테스트가 전부 설정 오류로 실패합니다. `require.resolve` 기반 매핑이 필요합니다.

검증: tsc·eslint(변경 4파일)·lint:typography EXIT=0, jest worktree 설정 6 suites/97 tests 통과, 금지 경로 diff 비어 있음. 디자인 일치는 HTML CSS 수치↔RN 스타일 대조와 기준 PNG 육안 비교로 맞췄습니다. **실기기·시뮬레이터·웹 실렌더는 검증하지 않았습니다.** 37/38 제안 diff는 tsc·jest 미실행.
위험·영향 범위: 4개 설정 화면의 겉모습만 바뀝니다(SettingSection 대신 로컬 카드 사용, 여백 16→20, 라디오·Q/A 마커 모양). 핸들러·조건 분기·카피는 그대로입니다. 잘못되면 해당 화면 레이아웃(간격·대비)만 영향을 받습니다. SettingToggle·AccentColorSwatches·ThemeModePreviewCard 내부 스타일은 A 레인 것이라 디자인과 미세하게 다를 수 있습니다.
되돌리는 법: `git revert b2f5d8c4 005b5d76 80919070 df654a96` (아트보드별로 독립 revert 가능)
사용 스킬: 없음 — 순수 스타일 변경이라 TDD·디버깅 스킬 대상 아님. 레인 지정 스킬(react-native-development 등)은 시간 예산 때문에 로드하지 않음. 대신 repo 규칙(react-native-patterns·path-aliases·typescript-strict)을 직접 적용함.
테스트: 해당 없음 — 시각 변경만 있음. 기존 동작·텍스트 단언 97건을 수정 없이 통과(worktree 설정).
기존 실패: jest 원래 명령의 lucide-react-native 매핑 설정 오류(중첩 worktree 환경). 수정하지 않은 Privacy/Terms 테스트에서도 재현됨.
