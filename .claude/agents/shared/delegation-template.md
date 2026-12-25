---
name: delegation-template
description: Structured template for delegating tasks to subagents with clear boundaries
---

# Task Delegation Template

Structured format for delegating tasks to subagents to prevent duplicated work and gaps.

**Source**: [Anthropic Multi-Agent Research System](https://www.anthropic.com/engineering/multi-agent-research-system)

> "Early versions suffered from agents duplicating work, leaving gaps, emphasizing the importance of detailed task descriptions for effective delegation."

## Required Elements

Every task delegation MUST include all four elements:

### 1. Objective
Clear, specific goal statement
- What success looks like
- Measurable outcome
- Acceptance criteria

### 2. Output Format
Expected deliverable structure
- File paths and naming conventions
- Code style requirements
- Documentation expectations

### 3. Tools & Sources
Resources to use
- Skills to invoke
- Reference files to consult
- APIs or services to use

### 4. Task Boundaries
Explicit exclusions to prevent overlap
- Files to NOT modify
- Actions to NOT take
- Dependencies to wait for

---

## Template

```markdown
## Task: {descriptive_task_name}

### Objective
{Clear statement of what needs to be accomplished}

Success Criteria:
- [ ] {criterion_1}
- [ ] {criterion_2}
- [ ] {criterion_3}

### Output Format
**Location**: 격리된 worktree (Agent 호출 시 `isolation: "worktree"` 옵션 사용 — 결과 패치는 메인이 통합)

**Files to create:**
- `{FileName}.tsx` - {description}
- `{FileName}.test.tsx` - {description}

**Code Requirements:**
- TypeScript strict mode
- Use path aliases (@components, @services)
- Follow existing patterns in {reference_file}

### Tools & Sources
**Invoke skill**: `{skill_name}`

**Reference files:**
- `{path_to_reference_1}` - {why to reference}
- `{path_to_reference_2}` - {why to reference}

**APIs/Services:**
- {api_name} - {how to use}

### Task Boundaries

**DO NOT:**
- Modify files in: `{excluded_paths}`
- Implement: `{excluded_features}` (other agent handles)
- Write: `{excluded_outputs}` (other agent handles)

**WAIT FOR:**
- `{dependency_agent}` to complete: `{what to wait for}`

**STOP IF:**
- You need to modify excluded files
- Task scope exceeds defined boundaries
- Blocking dependency not yet complete
```
