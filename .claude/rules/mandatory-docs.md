# 영역별 참조 문서

코드를 고치기 전, 아직 컨텍스트에 없는 해당 영역 문서를 읽는다. 코드만으로 알기 어려운 기존 결정이 들어 있다.

| 수정 대상 | 읽을 문서 |
|-----------|---------------|
| `functions/` | `functions/CLAUDE.md` (자동 로드) |
| Firestore 보안 규칙 | `firestore.rules`, `firestore.indexes.json` |
| 디자인 시스템 | `DESIGN_SYSTEM_2024_CHANGELOG.md`, `docs/design/` 의 관련 문서 |
| 새 스크린·내비게이션 | `App.tsx`, `src/navigation/` |
| 도착 데이터 소스·운영 전환 | `docs/realtime-arrival-contract.md`, `docs/runbooks/` |

## 문서 관리

- `CLAUDE.md`에 새 기능 설명 추가 금지 → 적절한 `docs/` 에 추가
- 기능 구현 후 관련 문서(`DEPLOYMENT.md`, `docs/design/*` 등)를 갱신한다
- ADR 또는 Phase 결과물은 `dev/active/<phase>/`에 보관 → 완료 후 `dev/archive/`로 이동
