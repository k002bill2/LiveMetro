# min-font-15-p3-fix1 REPORT

## 변경
- src/components/settings/NotificationTimeline.tsx: 순수 함수 layoutOutsideLabels(겹치면 퇴근을 2번째 줄, 트랙 clamp, 간격 ≥4dp), outsideLabelBoxWidth/RowHeight(fontScale 반영). 바깥 라벨 width 고정→minWidth, 행 minHeight=줄 수×ceil(20×fontScale), 라벨 minHeight=행 높이. fontScale은 useWindowDimensions.
- src/components/settings/__tests__/NotificationTimeline.test.tsx: 재현 입력 3개·fontScale 1.5·일반 입력 회귀·렌더 top 테스트 추가.

## RED→GREEN
- RED(수정 전 구현 + 새 테스트): logs/red.log — 7 failed / 16 passed (EXIT=1)
- GREEN: jest src/components/settings src/styles — 20 suites, 142 tests passed

## 재현 입력별 전/후
| 입력 | 전 | 후 |
|---|---|---|
| 출근21:00·퇴근22:00 (335) | 같은 행, 간격<폭 → 겹침 | 출근 row0 / 퇴근 row1 |
| 출근23:00·퇴근22:00 (335) | 완전 겹침 | row0 / row1 |
| 출근08:00·퇴근09:00 (295) | 겹침 | row0 / row1 |
| 일반(출근 바깥 1, 퇴근 안) | 한 줄 | 동일(회귀 테스트) |

## EXIT
| 명령 | EXIT |
|---|---|
| tsc --noEmit | 0 |
| eslint 2파일 --max-warnings 0 | 0 |
| jest settings+styles | 0 |
| lint:typography:audit | 0 |

검증: 위 4개 명령 실행(logs/*.log). 실렌더·기기 확대 시 실제 줄바꿈은 미검증(Jarvis 담당).
위험·영향 범위: NotificationTimeline 바깥 라벨 배치만. outsideLabelLeft는 export 유지(미사용, 기존 테스트용). fontScale>1에서 라벨 상자 폭 확대 가정(근사).
되돌리는 법: 이 커밋 git revert (SHA는 git log -1 --format=%h -- dev/active/min-font-15-p3-fix1/REPORT.md 참조).
사용 스킬: 없음 — 소규모 직접 구현(TDD 절차 수동 적용: 테스트 추가 후 구현 원복 상태로 RED 로그 채취).
테스트: 위 추가분. 기존 실패: 없음.
