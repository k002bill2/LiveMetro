---
name: deploy-with-tests
description: 테스트 검증 후 빌드/배포 실행
allowed-tools: Bash(npm *), Bash(npx *), Bash(eas *)
---

# Deploy with Tests

Firebase Functions 와 RN 앱을 모두 검증한 뒤 RN 앱을 EAS 로 빌드합니다. Functions 배포는 main 푸시 때 `firebase-deploy.yml` 이 수행합니다.
**단계를 절대 건너뛰지 마세요. 어떤 단계든 실패하면 계속하기 전에 멈추고 수정하세요.**

## Checklists

배포 전 다음 체크리스트를 참조하세요:
- `.claude/checklists/deployment.md` - 사전 검증, 환경 설정, 빌드, 배포 후 확인, 롤백 계획

## 실행 단계

### 1. Firebase Functions 사전 검증

```bash
(cd functions && npx tsc --noEmit)
```

### 2. Frontend 사전 검증

순서대로 실행하고 모두 통과해야 다음 단계로 진행:

```bash
npx tsc --noEmit
npm run lint
npm test -- --coverage
```

### 3. 커버리지 확인

커버리지 임계값 확인:
- Statements: 75% 이상
- Functions: 70% 이상
- Branches: 60% 이상

**임계값 미달 시 배포 중단**

### 4. 빌드 프로파일 선택

사용자에게 빌드 프로파일 확인:
- `development`: 개발용 빌드
- `preview`: 테스트용 빌드
- `production`: 프로덕션 빌드

### 5. 빌드 실행

```bash
npm run build:preview
# 또는
npm run build:production
```

### 6. 빌드 상태 확인

EAS 클라우드 빌드이므로 명령이 출력한 URL 에서 플랫폼별 상태와 산출물을 확인한다.

## 실패 시

```
DEPLOY BLOCKED
Step Failed: {단계}
Reason: {이유}

에러를 모두 수정한 후 재시도: /deploy-with-tests
```
