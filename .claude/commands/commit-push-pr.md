---
name: commit-push-pr
description: 커밋, 푸시, PR 생성 자동화 워크플로우
allowed-tools: Bash(git *), Bash(gh *)
---

# Git Commit → Push → PR 자동화

이 커맨드는 변경사항을 분석하고 커밋, 푸시, PR 생성을 자동으로 수행합니다.

## 워크플로우

### 1. 현재 상태 확인
먼저 git status와 git diff를 실행하여 변경사항을 파악하세요:

```bash
git status
git diff --stat
```

### 2. 변경사항 분석
변경된 파일들을 분석하여:
- 변경 유형 파악 (기능 추가, 버그 수정, 리팩토링, 문서 등)
- 영향 범위 확인 (컴포넌트, 서비스, 훅 등)
- 브레이킹 체인지 여부 확인

### 3. 커밋 메시지 생성
Conventional Commits 형식으로 커밋 메시지를 생성하세요:
- `feat:` 새 기능
- `fix:` 버그 수정
- `refactor:` 리팩토링
- `docs:` 문서 변경
- `test:` 테스트 추가/수정
- `chore:` 빌드, 설정 변경

### 4. 스테이징 · 커밋 · 푸시

현재 브랜치가 `main` 이면 커밋 전에 작업 브랜치를 만든다 (`git switch -c <접두사>/<이름>`). main 에 직접 푸시하지 않는다.

먼저 `git status`로 변경 파일을 확인하고 **명시적으로** 스테이징하세요:

```bash
git status                    # 변경 파일 확인
git add <변경한_파일들>       # 명시적 스테이징 (git add . 금지)
git commit -m "커밋메시지"
git push origin HEAD
```

현재 브랜치가 원격에 없으면:
```bash
git push -u origin HEAD
```

> ⚠️ **`git add .` 금지** — 다중 세션 환경에서 다른 작업의 변경/untracked 파일까지
> 스테이징해 surgical commit을 깨뜨립니다. 항상 변경한 파일만 명시적으로 add 하세요.

### 5. PR 생성
GitHub CLI를 사용하여 PR을 생성하세요:

```bash
gh pr create --title "PR 제목" --body "$(cat <<'EOF'
## Summary
- 변경사항 요약 (1-3개 bullet points)

## Changes
- 구체적인 변경 내용

## Test Plan
- [ ] 테스트 계획 항목

---
🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

## 주의사항
- 커밋 전 `/verify-app` 통과 필수 (마지막 변경 이후 결과만 인정)
- 민감한 정보 (API 키, 비밀번호) 포함 여부 확인
- 브랜치 이름은 `feature/`, `fix/`, `refactor/` 접두사 사용
- 머지 후 ghost-merge 검증 필수: PR 상태가 `MERGED` 여도 main 에 없을 수 있다. squash 병합은 PR head 가 main 의 조상이 아니므로 `gh pr view <번호> --json mergeCommit` 의 커밋으로 확인한다:
  `git fetch origin && git merge-base --is-ancestor <mergeCommit> origin/main`
