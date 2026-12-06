# REPORT — delay-noti-badge-pad

커밋: f5636348 (fix/delay-noti-badge-pad, 로컬, push 안 함)

## 변경
- src/screens/settings/DelayNotificationScreen.tsx: 배지 패딩 조건 length>2 → length>1, lineBadgeTextWide(스타일+사용처) 삭제
- src/screens/settings/__tests__/DelayNotificationScreen.test.tsx: 'Line badge padding' 2건 추가

## RED→GREEN
- RED(수정 전 소스, stash로 확인): logs/red.log — 공항·분당 paddingHorizontal Expected 6 / Received undefined, 1 failed
- GREEN: 수정 후 전체 통과

## EXIT
| 명령 | EXIT |
|---|---|
| npx tsc --noEmit | 0 |
| eslint (소스+테스트, max-warnings 0) | 0 |
| CI=1 jest src/screens/settings src/styles | 0 (16 suites, 403 tests 통과; minFontSize 가드 포함) |

검증: 위 3개 명령 fresh 실행. 실렌더(시뮬레이터)는 미검증(Jarvis 담당).
위험·영향 범위: 지연 알림 화면 노선 배지만. 2글자 배지가 좌우 6dp 늘어남(공항·분당·신분당 등), 1글자는 동일. 글자 크기 13 유지.
되돌리는 법: git revert f5636348
사용 스킬: test-driven-development 방식(RED 먼저) 적용 — 별도 Skill 호출은 없음.
테스트: 추가 2건, RED→GREEN 위 기록.
기존 실패: 없음.
