---
allowed-tools: Bash(git:*), Read, Write
description: 작업 상태 저장/복원 (WIP 커밋)
argument-hint: [save|restore] [설명]
---

# Checkpoint

작업 중간 상태를 저장하고 복원합니다.

## Save (저장)

```bash
git status --short
git add -- <이번 작업에서 바꾼 파일>   # git add -A 금지
git commit -m "checkpoint: [설명 또는 자동 생성]"
```

현재 작업 상태를 WIP 커밋으로 저장합니다.

## Restore (복원)

최근 checkpoint 커밋을 찾아서:
```bash
git log --oneline --grep="checkpoint:" -5
```

선택한 checkpoint의 파일 상태로 돌아가기 (`git status`가 깨끗할 때만):
```bash
git switch -c restore/[이름] [checkpoint-hash]
```
`git reset --soft`는 커밋만 풀고 파일은 되돌리지 않는다.

## 사용 시점

- 큰 작업 중 중간 저장
- 위험한 변경 전 안전망
- 컨텍스트 50% 도달 전 상태 보존
- 새 세션으로 넘기기 전 상태 저장
