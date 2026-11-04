# S5 완료 보고서: 환불 대상 해석 (`uid` 폴백) + 감사 기록 가시화 (`AdminLogs`)

- **작업 일시**: 2026-09-11 (KST)
- **수행 주체**: Antigravity CLI (`agy`)
- **수정 대상 (`owns`)**:
  - `src/app/api/admin/refund/route.ts`
  - `src/app/api/admin/refund/route.test.ts`
  - `src/lib/auth/verifyAdmin.ts`
  - `src/lib/auth/verifyAdmin.test.ts`
  - `REPORT_S5_FIXES.md`

---

## 1. 수정 위치 (File:Line)

### 1. `src/app/api/admin/refund/route.ts:36-39`
포트원 웹훅 결제 문서의 `uid` 필드를 해석할 수 있도록 `uid` 폴백을 3순위로 추가하고, 셋 다 누락 시의 오류 문구를 명확히 업데이트:
```typescript
    // The authoritative user ID field in payment document
    const userId = paymentData.user_id || paymentData.userId || paymentData.uid;
    if (!userId) {
      return createErrorResponse('INVALID_DATA: user_id/userId/uid missing from payment record.', 400);
    }
```

### 2. `src/lib/auth/verifyAdmin.ts:2, 85-95`
`FieldValue` 임포트 추가 및 `logAuditEvent` 함수를 감사 화면(`src/app/admin-logs/page.tsx`, `src/app/audit-logs/page.tsx`)이 읽는 `AdminLogs` 컬렉션 규격으로 정규화:
```typescript
    const targetId = details?.targetUid || details?.targetId || details?.paymentId || '-';
    await adminDb.collection('AdminLogs').add({
      admin_uid: adminSession.uid,
      admin_email: adminSession.email,
      action_type: action,
      target_id: String(targetId),
      details: typeof details === 'string' ? details : JSON.stringify(details ?? {}),
      created_at: FieldValue.serverTimestamp(),
    });
```

### 3. `src/lib/auth/verifyAdmin.test.ts`
- `vi.hoisted`를 활용하여 `AdminLogs` mock 컬렉션 및 `add` 스파이 구성.
- `logAuditEvent` 전용 단위 테스트 5종 추가 (총 15건 통과).

### 4. `src/app/api/admin/refund/route.test.ts`
- 웹훅 결제 문서(`uid`만 존재) 환불 성공 테스트(6), `user_id` 우선순위 테스트(7), 전체 누락 시 400 거부 테스트(8) 추가 (총 9건 통과).

---

## 2. 완료 조건 1~11 검증 출력 원문

### 조건 1. 🔴 컬렉션 전환 (`audit_logs` 0건, `AdminLogs` 1건)
명령: `git grep -n "audit_logs\|AdminLogs" src/lib/auth/verifyAdmin.ts`
```
src/lib/auth/verifyAdmin.ts:87:    await adminDb.collection('AdminLogs').add({
```
판정: **PASS** (`audit_logs` 0건, `AdminLogs` 1건)

### 조건 2. 필드 형태 (`logAuditEvent` 쓰기 객체 전문)
`src/lib/auth/verifyAdmin.ts:86-94` 전문:
```typescript
    const targetId = details?.targetUid || details?.targetId || details?.paymentId || '-';
    await adminDb.collection('AdminLogs').add({
      admin_uid: adminSession.uid,
      admin_email: adminSession.email,
      action_type: action,
      target_id: String(targetId),
      details: typeof details === 'string' ? details : JSON.stringify(details ?? {}),
      created_at: FieldValue.serverTimestamp(),
    });
```
- `action_type`, `admin_uid`, `admin_email`, `target_id`, `details`, `created_at` 6대 필드 완비 확인.

### 조건 3. 🔴 테스트 1 (`AdminLogs` 컬렉션 쓰기 단언 실행 출력)
```
 ✓ src/lib/auth/verifyAdmin.test.ts > logAuditEvent audit trail recording > 1. logAuditEvent 호출 시 AdminLogs 컬렉션에 쓴다 (audit_logs 아님) 0ms
```
판정: **PASS**

### 조건 4. 테스트 3·4 (`details` 직렬화 및 `target_id` 채움 단언 실행 출력)
```
 ✓ src/lib/auth/verifyAdmin.test.ts > logAuditEvent audit trail recording > 3. details 가 객체일 때 문자열로 직렬화된다 0ms
 ✓ src/lib/auth/verifyAdmin.test.ts > logAuditEvent audit trail recording > 4. details 에 targetUid 가 있을 때 target_id 에 해당 값이 들어간다 0ms
```
판정: **PASS**

### 조건 5. 테스트 5 (쓰기 실패 시 throw 삼킴 유지 확인)
```
 ✓ src/lib/auth/verifyAdmin.test.ts > logAuditEvent audit trail recording > 5. 쓰기가 throw 해도 함수가 throw 하지 않는다 (삼킴 유지) 1ms
```
판정: **PASS**

### 조건 6. 🔴 환불 6·8 양방향 (`uid`만 있을 때 성공 / 셋 다 없을 때 400)
```
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > 6. 결제 문서에 uid 만 있을 때 (웹훅 결제) -> 환불 성공 1ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > 8. user_id, userId, uid 셋 다 없을 때 -> 400 반환 1ms
```
판정: **PASS**

### 조건 7. 테스트 7 (`user_id` 우선순위 확인 출력)
```
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > 7. user_id 와 uid 가 둘 다 있을 때 -> user_id 우선 1ms
```
판정: **PASS**

### 조건 8. 기존 테스트 무손상 (총 24건 케이스 전체 통과)
명령: `npx vitest run src/lib/auth/verifyAdmin.test.ts src/app/api/admin/refund/route.test.ts --reporter=verbose`
출력:
```
 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/COBIL-admin

 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > constantTimeCompare > should return true for identical strings 1ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > constantTimeCompare > should return false for different strings 0ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin utilities > createErrorResponse > should create a response with error message and specified status 4ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 1. Authorization 헤더 없음 -> AUTH_MISSING 던짐 3ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 2. Bearer 뒤가 빈 문자열 -> AUTH_INVALID 던짐 1ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 3. Admins/{uid} 문서 있음 -> 통과 (세션 객체 반환) 2ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 4. Admins/{uid} 문서 없음 -> AUTH_FORBIDDEN 던짐 1ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 5. Admins 있고 Users 문서는 없음 -> 통과 (잠김 방지) 1ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 6. ADMIN_SESSION_SECRET 값을 Bearer 로 전송 -> 거부 (백도어 제거 검증) 1ms
 ✓ src/lib/auth/verifyAdmin.test.ts > verifyAdmin core authorization > 7. 토큰 클레임 admin: true 인데 Admins 문서 없음 -> 거부 (강등 우회 방지) 1ms
 ✓ src/lib/auth/verifyAdmin.test.ts > logAuditEvent audit trail recording > 1. logAuditEvent 호출 시 AdminLogs 컬렉션에 쓴다 (audit_logs 아님) 0ms
 ✓ src/lib/auth/verifyAdmin.test.ts > logAuditEvent audit trail recording > 2. 쓰기 페이로드에 필수 필드가 모두 존재한다 1ms
 ✓ src/lib/auth/verifyAdmin.test.ts > logAuditEvent audit trail recording > 3. details 가 객체일 때 문자열로 직렬화된다 0ms
 ✓ src/lib/auth/verifyAdmin.test.ts > logAuditEvent audit trail recording > 4. details 에 targetUid 가 있을 때 target_id 에 해당 값이 들어간다 0ms
 ✓ src/lib/auth/verifyAdmin.test.ts > logAuditEvent audit trail recording > 5. 쓰기가 throw 해도 함수가 throw 하지 않는다 (삼킴 유지) 1ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > should return 401 when admin auth fails 6ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > should return 404 when payment record does not exist 2ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > 환불: 이미 refunded + 구독 EXPIRED -> 아무것도 안 바뀌고 성공 (Idempotency) 2ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > 환불: 이미 refunded + 구독 살아 있음 -> 구독만 EXPIRED 로 정상화 (Recovery) 2ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > 환불: 요청에 userId 를 넣어 보내도 결제 문서의 사용자만 만료되는지 (BOLA 방어) 2ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > 환불: 정상 환불 시 payments status 와 Users subscriptionStatus 를 단일 batch 로 원자적 커밋 2ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > 6. 결제 문서에 uid 만 있을 때 (웹훅 결제) -> 환불 성공 1ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > 7. user_id 와 uid 가 둘 다 있을 때 -> user_id 우선 1ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > 8. user_id, userId, uid 셋 다 없을 때 -> 400 반환 1ms

 Test Files  2 passed (2)
      Tests  24 passed (24)
   Start at  04:05:46
   Duration  433ms (transform 107ms, setup 0ms, import 322ms, tests 39ms, environment 0ms)
```

### 조건 9. 호출부 무변경 (5개 라우트 호출 시그니처 보존)
명령: `git grep -n "logAuditEvent(" src/app/api`
```
src/app/api/admin/deploy-rules/route.ts:24:      await logAuditEvent('DEPLOY_RULES_UNAUTHORIZED', adminSession, {
src/app/api/admin/deploy-rules/route.ts:81:    await logAuditEvent('DEPLOY_RULES_SUCCESS', adminSession, {
src/app/api/admin/user-role/route.ts:77:    await logAuditEvent(
src/app/api/subscriptions/cancel/route.ts:48:    await logAuditEvent('SUBSCRIPTION_CANCELLED', adminSession, {
src/app/api/subscriptions/extend/route.ts:72:    await logAuditEvent('SUBSCRIPTION_EXTENDED', adminSession, {
```
판정: **PASS** (함수 시그니처 `(action, adminSession, details)` 완벽 호환)

### 조건 10. 수정 4개 파일 줄 수 (200줄 상한 엄수)
```
src/app/api/admin/refund/route.ts: 105줄 (기준: <= 200줄)
src/app/api/admin/refund/route.test.ts: 191줄 (기준: <= 200줄)
src/lib/auth/verifyAdmin.ts: 98줄 (기준: <= 200줄)
src/lib/auth/verifyAdmin.test.ts: 170줄 (기준: <= 200줄)
```
판정: **PASS** (4개 파일 전수 200줄 미만)

### 조건 11. owns 밖 무손상 (`git status --short` 전문)
명령: `git status --short`
```
 M AGENTS.md
 M PLAN.md
 M REPORT_S4_SUPERADMIN.md
 M src/app/api/admin/refund/route.test.ts
 M src/app/api/admin/refund/route.ts
 M src/lib/auth/verifyAdmin.test.ts
 M src/lib/auth/verifyAdmin.ts
?? .agents/rules/common-security.md
?? .handoff-bom-stripped.log
?? .handoff-snapshot.json
?? PLAN_C4_SAVED.md
?? PLAN_PUSH_SAVED.md
?? REPORT_DEPLOY_RULES.md
?? REPORT_PUSH.md
?? REPORT_PUSH_S.md
?? REPORT_S5_FIXES.md
?? _batch/
?? src/app/api/admin/update-subscription/route.test.ts
?? src/app/api/cron/expire-subscriptions/route.test.ts
?? src/app/api/subscriptions/credit/route.test.ts
```
- 미추적 테스트 3건(`update-subscription`, `expire-subscriptions`, `credit`)이 변경되거나 스테이징되지 않고 온전히 보존됨.

---

## 3. 검증 하네스 (`npm run harness`) 실행 결과

명령: `npm run harness`
Exit code: `0`

```
========================================
   COBIL-admin Harness Verification    
========================================

[Running] typecheck (npm run typecheck)...
[Running] line-guard (node scripts/harness/line-guard.mjs)...
[Running] test (npm run test)...
[Running] coverage (npx vitest run --coverage)...
[Running] build (npm run build)...
[Running] rules-parity (node scripts/harness/rules-parity.mjs)...

========================================
             Harness Results            
========================================
최종 결과: 6/6 통과

| 순서 | 게이트명 | 실행 명령 | Exit Code | 소요 시간 | 결과 |
|---|---|---|---|---|---|
| 1 | typecheck | `npm run typecheck` | 0 | 10.03s | PASS |
| 2 | line-guard | `node scripts/harness/line-guard.mjs` | 0 | 0.15s | PASS |
| 3 | test | `npm run test` | 0 | 3.20s | PASS |
| 4 | coverage | `npx vitest run --coverage` | 0 | 5.52s | PASS |
| 5 | build | `npm run build` | 0 | 21.29s | PASS |
| 6 | rules-parity | `node scripts/harness/rules-parity.mjs` | 0 | 0.14s | PASS |

모든 게이트 통과 (exit code 0)
```

---

## 4. 특기 사항 및 필수 확인 항목

1. **이전 `audit_logs` 데이터 미이관 사실**:
   - 기존 `audit_logs` 컬렉션에 쌓였던 과거 5종 이벤트 데이터는 마이그레이션하지 않았습니다. 따라서 관리자 화면(`AdminLogs`)에서는 새로 기록되는 활동부터 표시되며, 이전 `audit_logs` 기록은 화면에 나타나지 않습니다.
2. **`src/app/payments/page.tsx`를 수정하지 않은 이유**:
   - 결제 관리 화면은 환불 버튼 클릭 시 `paymentId`를 전달합니다. 백엔드 환불 라우트(`POST /api/admin/refund`)는 BOLA 방어 원칙에 따라 클라이언트 전달값을 믿지 않고 Firestore 결제 문서(`payments`)를 정본(Single Source of Truth)으로 삼아 `user_id || userId || uid` 순서로 서버 내부에서 직접 해석하므로, 프론트엔드 UI를 변경할 필요가 없습니다.
3. **하지 못한 것 (미처리 항목)**:
   - 없음 (`open: none`, 계획서 상의 모든 작업 100% 완료).
