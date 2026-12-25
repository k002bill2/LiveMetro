---
name: sync-registry
description: 에이전트·커맨드 레지스트리 동기화
allowed-tools: Read, Bash(node .claude/scripts/sync-registry.js*)
---

# Registry Sync

에이전트와 커맨드의 frontmatter 를 읽어 레지스트리를 다시 만든다.

```bash
node .claude/scripts/sync-registry.js --agents --commands
```

갱신되는 파일: `.claude/agents-registry.json`, `.claude/commands-registry.json`

스킬 트리거는 `.claude/skill-rules.json`, 훅은 `.claude/settings.json` 에서 직접 관리한다. `--all` 은 쓰이지 않는 `hooks.json` 을 새로 만들므로 쓰지 않는다.
