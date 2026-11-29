# REPORT — dr-fix5
## 산식 (D1)
bottom-tabs uikit 항목: 바깥 View(tabBarItemStyle) + 안쪽 버튼 padding 5×2(+web <a> border 1). 기존 높이 68: 54(content) - 8(item) - 10 = 36 < 44(아이콘 28 + 라벨 16) → 라벨 잘림.
수정: height 75+inset(디자인 ≈75), paddingTop 6/paddingBottom 8+inset, border 1 → content 60 → 항목 padding 5×2 후 50 ≥ 44(+border 2 여유). tabBarItemStyle paddingVertical 0.
## 의견 보내기
분류 카드 padding 16→12, gap 12→8, 텍스트 영역 minWidth 0 → 부제 폭 약 +10px. 카피 불변.
## 게이트
tsc EXIT=0 / eslint --max-warnings 0 EXIT=0 / jest src/navigation src/screens/feedback 2 suites 20 tests EXIT=0 / lint-typography EXIT=0
## 디자인에만 있는 요소(미구현) / 공통 변경 요청
없음 (이번 변경은 스타일 값만).
## 기존 실패
없음
## 검증
위 게이트만 실행. 웹·실기기 실측 미수행(Jarvis 담당). 의견 보내기 줄바꿈이 해소됐는지는 렌더 미확인(약 10px 폭 확보는 산식 추정).
## 위험·영향 범위
탭바 높이 68→75 + inset: 모든 탭 화면 하단 여백 7px 증가. 의견 카드 padding 축소(16→12).
## 되돌리는 법
git revert f2faf3fc ddbeb555
사용 스킬: 없음 — 스타일 값 조정만
