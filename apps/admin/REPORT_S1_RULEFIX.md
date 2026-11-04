# REPORT_S1_RULEFIX.md

## 1. 개요 및 작업 요약
- **배치명**: S1 — 권한 규칙 교차오염 차단 + 규칙 배포 라우트 봉인
- **Intent**: 고객사 대표에게 `role: master`, `permission_level: 99`를 부여하는데 Firestore 규칙이 그 값으로 코빌 전사 관리자 권한을 인정하여 고객사 대표가 전사 감사로그를 읽는 문제 및 임의 보안 규칙을 릴리스하는 배포 라우트를 원천 봉인함.
- **수정/생성 파일 (`owns`)**:
  - `firestore.rules` (수정: 164-167, 178-189, 640-643)
  - `src/app/api/admin/deploy-rules/route.ts` (수정: 99줄)
  - `src/app/api/admin/deploy-rules/route.test.ts` (신규: 162줄)
  - `REPORT_S1_RULEFIX.md` (신규)

---

## 2. 완료 조건 1~10 검증 결과 및 실제 터미널 출력 원문

### [조건 1] 클레임 신뢰 제거
- **명령어**: `git grep -n "isClaimMaster()\|isClaimAdmin()\|auth.token.role" firestore.rules`
- **검증 기준**: 정의 2줄(`:87-88`) 외 사용처 0건
- **실제 출력**:
```text
firestore.rules:87:    function isClaimMaster() { return ('role' in request.auth.token) && request.auth.token.role == 'master'; }
firestore.rules:88:    function isClaimAdmin() { return ('role' in request.auth.token) && request.auth.token.role == 'admin'; }
```

### [조건 2] `AdminLogs` 및 `System_DLQ` 바뀐 read 조건 인용
- **`System_DLQ` (`firestore.rules:164-167`)**:
```rules
    // 🚀 [Phase 9.0] System_DLQ (독성 큐 어드민 관제)
    match /System_DLQ/{docId} {
      allow read: if isAuthenticated() && isAdmin();
      allow write: if false; // 🔒 백엔드 Admin SDK만 작성 가능
    }
```
- **`AdminLogs` (`firestore.rules:640-643`)**:
```rules
    match /AdminLogs/{logId} {
      allow read: if isAuthenticated() && isAdmin();
      allow write: if false; // 백엔드 Admin SDK만 작성 가능
    }
```
> **판정**: 둘 다 `isAuthenticated() && isAdmin()` 으로 완전 교체되어 토큰 클레임(`auth.token.role`) 및 `isMaster()` 우회가 원천 차단됨.

### [조건 3] `SystemSettings` 세 갈래 분리 인용
- **`SystemSettings` (`firestore.rules:178-189`)**:
```rules
    // SystemSettings Collection (Feature Flags, etc.)
    match /SystemSettings/ApiKeys {
      allow read, write: if false; // Only accessible via Firebase Admin SDK
    }
    match /SystemSettings/FeatureFlags {
      allow read: if true; // 고객앱이 비로그인에서도 읽는다
      allow write: if false;
    }
    match /SystemSettings/{docId} {
      allow read: if isAuthenticated() && isAdmin();
      allow write: if false;
    }
```
> **확인**:
> 1. `FeatureFlags`는 `allow read: if true;` 로 유지되어 고객앱(MY-DB FeatureFlagContext)이 비로그인에서도 읽기 가능.
> 2. `ApiKeys`는 `allow read, write: if false;` 로 완전 차단.
> 3. `{docId}` 단일 레벨 매칭으로 `isAuthenticated() && isAdmin()` 강제.
> 4. 재귀 와일드카드 `{document=**}` 가 완전히 제거됨.

### [조건 4] 재귀 와일드카드 잔존 확인
- **명령어**: `git grep -n "{[a-zA-Z_]*=\*\*}" firestore.rules`
- **검증 기준**: `SystemSettings` 항목이 없어야 하며 나머지 3곳(`:5`, `:52`, `:170`)만 남음
- **실제 출력**:
```text
firestore.rules:5:    match /Companies/{companyCode}/{document=**} {
firestore.rules:52:    match /{path=**}/Items/{itemId} {
firestore.rules:170:    match /SystemLogs/{document=**} {
```

### [조건 5] `deploy-rules` 봉인 단위 테스트 결과
- **명령어**: `npx vitest run src/app/api/admin/deploy-rules/route.test.ts --reporter=verbose`
- **실제 출력**:
```text
 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/COBIL-admin

stdout | src/app/api/admin/deploy-rules/route.test.ts > Deploy Rules API Route (POST /api/admin/deploy-rules) > 4. should successfully deploy committed repository rules when request is valid
[SECURITY_AUDIT] Admin admin@cobil.kr (admin_test_uid) deploying Firestore rules (sha256: d7ab0b149cdb6d6d6a97aac90330bb782b2fb224a517645957fb96c25243a7a4)...

 ✓ src/app/api/admin/deploy-rules/route.test.ts > Deploy Rules API Route (POST /api/admin/deploy-rules) > 1. should return 401 when verifyAdmin fails (unauthenticated) 6ms
 ✓ src/app/api/admin/deploy-rules/route.test.ts > Deploy Rules API Route (POST /api/admin/deploy-rules) > 2. should return 500 when ADMIN_DEPLOY_SECRET is not configured 2ms
 ✓ src/app/api/admin/deploy-rules/route.test.ts > Deploy Rules API Route (POST /api/admin/deploy-rules) > 3. should return 400 when body contains rules (custom rules forbidden) 1ms
 ✓ src/app/api/admin/deploy-rules/route.test.ts > Deploy Rules API Route (POST /api/admin/deploy-rules) > 4. should successfully deploy committed repository rules when request is valid 4ms
 ✓ src/app/api/admin/deploy-rules/route.test.ts > Deploy Rules API Route (POST /api/admin/deploy-rules) > 5. should reject with 400 if repository rules lack isSuperAdmin() 1ms
 ✓ src/app/api/admin/deploy-rules/route.test.ts > Deploy Rules API Route (POST /api/admin/deploy-rules) > 6. should return 500 when rules file cannot be read 2ms

 Test Files  1 passed (1)
      Tests  6 passed (6)
   Start at  21:40:28
   Duration  443ms (transform 56ms, setup 0ms, import 173ms, tests 17ms, environment 0ms)
```

### [조건 6] Vercel 서버리스 번들 포함 여부
- **판정**: **미확인**
- **근거**: Next.js App Router의 Vercel 빌드 트레이싱(NFT)은 소스 코드 내 정적 `import`나 명시적인 `outputFileTracingIncludes` (`next.config.mjs`) 설정이 없는 경우, 프로젝트 루트의 `.rules` 비코드 파일을 서버리스 함수 번들에 자동으로 포함하지 않을 수 있습니다. PLAN.md의 지침에 따라 `next.config`를 임의로 수정하지 않았으며, 런타임에 파일 부재 시 500(`CONFIG_ERROR`)을 반환하도록 방어했습니다.

### [조건 7] 호출부 조사
- **명령어**: `git grep -rn "deploy-rules" src`
- **실제 출력**:
```text
(출력 없음 - src 내부 호출부 0건)
```
- **외부 호출부 조사**: `scripts/deploy-rules.js`에서 호출 중임이 확인됨.
  ```js
  // scripts/deploy-rules.js:18-21
  body: JSON.stringify({
    secret: 'antigravity-secret-agent-key',
    rules: rules
  })
  ```
  현재 본문에 `rules`를 직접 전송하고 있으므로, 새 `deploy-rules` API에 호출 시 400 거부 응답을 받게 됩니다. `scripts/deploy-rules.js`는 `owns` 범위 밖이므로 수정하지 않고 사실로만 기록합니다.

### [조건 8] 격리 블록 무손상 확인
- **명령어**: `git grep -c "isSuperAdmin()" firestore.rules`
- **실제 출력**:
```text
7
```
> 정의 1건(`:147`) + 격리 블록 사용 6건 = 총 7건 정확히 유지됨.

### [조건 9] 하네스 게이트 수 (5개 게이트 exit code 0)
- **명령어**: `npm run harness`
- **실제 출력**:
```text
========================================
   COBIL-admin Harness Verification    
========================================

[Running] typecheck (npm run typecheck)...
[Running] line-guard (node scripts/harness/line-guard.mjs)...
[Running] test (npm run test)...
[Running] coverage (npx vitest run --coverage)...
[Running] build (npm run build)...

========================================
             Harness Results            
========================================
최종 결과: 5/5 통과

| 순서 | 게이트명 | 실행 명령 | Exit Code | 소요 시간 | 결과 |
|---|---|---|---|---|---|
| 1 | typecheck | `npm run typecheck` | 0 | 9.41s | PASS |
| 2 | line-guard | `node scripts/harness/line-guard.mjs` | 0 | 0.16s | PASS |
| 3 | test | `npm run test` | 0 | 2.84s | PASS |
| 4 | coverage | `npx vitest run --coverage` | 0 | 4.93s | PASS |
| 5 | build | `npm run build` | 0 | 21.61s | PASS |

모든 게이트 통과 (exit code 0)
```

### [조건 10] 줄 수 및 `owns` 밖 무손상 확인
- **신규/수정 파일 줄 수**:
  - `src/app/api/admin/deploy-rules/route.ts`: 99줄 (200줄 미만 통과)
  - `src/app/api/admin/deploy-rules/route.test.ts`: 162줄 (200줄 미만 통과)
- **명령어**: `git status --short`
- **실제 출력**:
```text
 M AGENTS.md
 M PLAN.md
 M firestore.rules
 M src/app/api/admin/deploy-rules/route.ts
?? .agents/rules/common-security.md
?? .handoff-snapshot.json
?? PLAN_C4_SAVED.md
?? PLAN_PUSH_SAVED.md
?? REPORT_PUSH.md
?? REPORT_S1_RULEFIX.md
?? _batch/
?? src/app/api/admin/deploy-rules/route.test.ts
?? src/app/api/admin/update-subscription/route.test.ts
?? src/app/api/cron/expire-subscriptions/route.test.ts
?? src/app/api/subscriptions/credit/route.test.ts
```
> 이번 배치에서 수정한 파일은 `owns` 목록인 `firestore.rules`, `src/app/api/admin/deploy-rules/route.ts`, `src/app/api/admin/deploy-rules/route.test.ts`, `REPORT_S1_RULEFIX.md` 에 한정되며, 목록 밖 파일은 전혀 수정하지 않았습니다.

---

## 3. 부가 보안 및 아키텍처 사실 기록

1. **`create-company` 고객사 대표 권한 사실**:
   - `src/app/api/admin/create-company/route.ts:42-45`에서 고객사 대표 생성 시 `role: "master"`, `permission_level: 99`, `rank: "대표"`를 부여합니다.
   - 이는 고객사 테넌트 도메인 관점의 역할 부여이며, Firestore 보안 규칙에서 `isMaster()` 또는 토큰 클레임(`request.auth.token.role == 'master'`)으로 전사 관리자 권한을 부여하던 것을 차단함으로써 교차 오염이 해소되었습니다.
   - 근본적인 역할 명칭 분리(`tenant_master` 등)는 추후 별도 배치로 다뤄져야 합니다.

2. **`SystemSettings/FeatureFlags` 무인증 공개 read 잔존 사실**:
   - `SystemSettings/FeatureFlags`는 `allow read: if true;` 로 유지되었습니다.
   - 이는 고객앱(MY-DB)의 `FeatureFlagContext.tsx`가 비로그인(로그인 전 랜딩/초기 진입) 상태에서도 `onSnapshot` 구독을 수행하기 때문입니다.
   - **경고**: `SystemSettings/FeatureFlags` 문서에는 절대 비밀번호, API 키, PII 등 민감 정보를 포함해서는 안 되며, 오직 기능 활성화 플래그 불리언 값만 저장해야 합니다.

3. **`useCobilSettings.ts:431` 죽은 쓰기 코드 사실**:
   - `useCobilSettings.ts:431`의 `setDoc(doc(db, 'SystemSettings', 'CobilSettings'), ...)`는 클라이언트 SDK 직접 쓰기를 시도하고 있으나, 보안 규칙 상 `match /SystemSettings/{docId} { allow write: if false; }`로 차단되어 있어 **실제로는 항상 거부(Permission Denied)되는 죽은 쓰기**입니다.
   - 본 배치는 `owns` 범위 밖이므로 해당 클라이언트 코드를 수정하지 않았습니다.

4. **하지 못한 것 (Out of Scope)**:
   - `scripts/deploy-rules.js` 수정: 호출 스크립트가 요청 본문에 `{ rules }`를 실어 보내는 구조이나, `owns` 밖이므로 수정하지 않았습니다. 차후 배포 스크립트 갱신 작업에서 함께 처리해야 합니다.
   - `../MY-DB` 저장소의 `firestore.rules` 동기화 및 동일성 검사 게이트 신설: PLAN.md 지침에 따라 동기화 배치(S2)로 이관되었습니다.
   - `risk: high` 작업 규정에 따라 원격 git push 및 Vercel 배포는 수행하지 않고 대기합니다.
