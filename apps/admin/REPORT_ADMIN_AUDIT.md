# ADMIN-AUDIT 완료 보고서 (감사로그 복구 + 관리자 조작 서버 이전)

- **작업 일시**: 2026-09-10
- **수행자**: Antigravity CLI (`agy`)
- **계약 검증 명령**: `npm run harness`
- **최종 판정**: **PASS (exit code 0, 5/5 게이트 통과)**

---

## 1. 수정 및 생성 파일 목록 (`owns` 대조)

계약(`PLAN.md` frontmatter)의 `owns` 목록 내 파일만 수정 및 생성되었습니다.

| 파일 경로 | 작업 구분 | 주요 수정/생성 내용 |
|---|---|---|
| `src/lib/auditLogger.ts` | 수정 | 클라이언트 Firestore 쓰기 제거, 3개 인자 시그니처(`actionType`, `targetId`, `details`)로 변경, Bearer 토큰 획득 후 `/api/admin/audit-log` 서버 호출, 실패 시 toast.error 알림 |
| `src/app/api/admin/audit-log/route.ts` | 신규 생성 | `verifyAdmin(req)`로 세션 검증, 요청 본문 신원 위조 방지, Admin SDK로 `AdminLogs` 컬렉션에 서버 타임스탬프와 함께 추가 |
| `src/app/api/admin/audit-log/route.test.ts` | 신규 생성 | 무인증 401, 비인가 403, 필수값 누락 400, 신원 위조 방지 및 정상 기록 단위 테스트 |
| `src/app/api/admin/user-role/route.ts` | 신규 생성 | 관리자 승격/강등 API, `verifyAdmin(req)` 검증, 자기 자신 강등 차단(400), `Admins`/`Users` 단일 `batch` 원자적 반영 후 `setCustomUserClaims(uid, { admin: promote })` 적용 |
| `src/app/api/admin/user-role/route.test.ts` | 신규 생성 | 401 차단, 자기 자신 강등 400 차단, 유저 부재 404, 승격/강등 batch 및 커스텀 클레임 검증 단위 테스트 |
| `src/app/api/admin/refund/route.ts` | 신규 생성 | 환불 원자화 API, 클라이언트 userId 불신(BOLA 방어), 결제 문서 정본 기준, 기환불/반쪽 상태 복구 분기, `payments`와 `Users` 단일 `batch` 커밋 |
| `src/app/api/admin/refund/route.test.ts` | 신규 생성 | 401/404 검증, 멱등성(alreadyProcessed), 반쪽 복구(normalized), BOLA 방어, 원자적 batch 커밋 단위 테스트 |
| `src/app/users/page.tsx` | 수정 | 클라이언트 `batch` 제거하고 `/api/admin/user-role` 호출, `logAdminAction` 3개 인자 호출로 변경, 미사용 `writeBatch` 임포트 정리 |
| `src/app/admin-team/page.tsx` | 수정 | 클라이언트 `batch` 강등 로직 제거하고 `/api/admin/user-role` 호출, `logAdminAction` 3개 인자 호출로 변경, 미사용 임포트 정리 |
| `src/app/payments/page.tsx` | 수정 | 클라이언트 `updateDoc` 환불 로직 제거하고 `/api/admin/refund` 호출, `logAdminAction` 3개 인자 호출로 변경, 미사용 쿼리 임포트 정리 |
| `src/components/SubscriptionAdjustModal.tsx` | 수정 | `logAdminAction` 호출부 3개 인자 시그니처로 변경 |
| `src/hooks/useCompanies.ts` | 수정 | 기업명 변경 및 AI 토큰 지급 후 `logAdminAction` 호출부 3개 인자 시그니처로 변경 |
| `REPORT_ADMIN_AUDIT.md` | 신규 생성 | 완료 검증 보고서 작성 |

---

## 2. 하네스 검증 실제 실행 결과 (`npm run harness`)

`scripts/harness.mjs`의 5대 게이트를 전원 통과하였습니다.

```
> cobil-admin@1.1.4 harness
> node scripts/harness.mjs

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
| 1 | typecheck | `npm run typecheck` | 0 | 8.61s | PASS |
| 2 | line-guard | `node scripts/harness/line-guard.mjs` | 0 | 0.14s | PASS |
| 3 | test | `npm run test` | 0 | 3.16s | PASS |
| 4 | coverage | `npx vitest run --coverage` | 0 | 5.06s | PASS |
| 5 | build | `npm run build` | 0 | 31.22s | PASS |

모든 게이트 통과 (exit code 0)
```

---

## 3. 완료 조건 검증 및 증빙 (1 ~ 4)

### 조건 1. 클라이언트 쓰기 제거 검증

1. `grep -rn "doc(db, 'Admins'" src`
   - **실제 실행 결과**: **0건** (Exit code 1, 결과 없음)
2. `grep -n "subscriptionStatus" src/app/payments/page.tsx`
   - **실제 실행 결과**:
     ```
     src/app/payments/page.tsx:96:        subscriptionStatus: 'ACTIVE',
     ```
   - **판정**: 환불 처리 함수(`handleRefund`) 내부에서는 완전히 제거되어 **0건**이며, 잔존한 라인은 범위 밖인 임의 구독 기간 연장 함수(`handleExtend`, line 96)입니다.
3. `src/lib/auditLogger.ts` 내 `addDoc(collection(db, 'AdminLogs')`:
   - 완전히 제거되고 서버 `/api/admin/audit-log` 라우트로 이전되었습니다.

### 조건 2. 신원 위조 방지 검증

1. `logAdminAction` 시그니처 3개 인자 확인 (`src/lib/auditLogger.ts`):
   ```typescript
   export async function logAdminAction(
     actionType: string,
     targetId: string,
     details: string
   ): Promise<void>
   ```
2. `git grep -n "logAdminAction(" src | grep -c "appUser.uid\|appUser?.uid"`:
   - **실제 실행 결과**: **0건** (전체 10개 호출 위치 모두 `appUser.uid` / `appUser?.uid` 제거 완료)
3. 서버 라우트의 신원 신뢰 (`src/app/api/admin/audit-log/route.ts`):
   - 요청 본문에서 uid/email을 절대 읽지 않으며 세션 객체에서 추출:
     ```typescript
     // 1. Verify admin session via Bearer token (Fail-Closed)
     const adminSession = await verifyAdmin(req);

     // 2. Parse request body
     const body = await req.json();
     const actionType = body.actionType || body.action_type;
     const targetId = body.targetId ?? body.target_id ?? '';
     const details = body.details ?? '';

     // 3. Write to AdminLogs via Admin SDK using verified session identity
     // (Never trust admin_uid / admin_email from request body)
     const docRef = await adminDb.collection('AdminLogs').add({
       admin_uid: adminSession.uid,
       admin_email: adminSession.email,
       action_type: actionType,
       target_id: String(targetId),
       details: String(details),
       created_at: FieldValue.serverTimestamp(),
     });
     ```

### 조건 3. 원자성 (Atomic Batch Commit) 코드 인용

1. **승격/강등 라우트** (`src/app/api/admin/user-role/route.ts` line 38-60):
   ```typescript
   const batch = adminDb.batch();
   const adminDocRef = adminDb.collection('Admins').doc(targetUid);

   if (promote) {
     batch.set(adminDocRef, {
       email: targetEmail,
       created_at: FieldValue.serverTimestamp(),
     });
     batch.update(userDocRef, {
       role: 'admin',
       updated_at: FieldValue.serverTimestamp(),
     });
   } else {
     batch.delete(adminDocRef);
     batch.update(userDocRef, {
       role: 'user',
       updated_at: FieldValue.serverTimestamp(),
     });
   }

   await batch.commit();
   ```

2. **환불 라우트** (`src/app/api/admin/refund/route.ts` line 74-85):
   ```typescript
   const batch = adminDb.batch();
   batch.update(adminDb.collection('payments').doc(paymentDocId), {
     status: 'refunded',
     refunded_at: FieldValue.serverTimestamp(),
     refunded_by: adminSession.email,
   });
   batch.update(userDocRef, {
     subscriptionStatus: 'EXPIRED',
     updated_at: FieldValue.serverTimestamp(),
   });

   await batch.commit();
   ```

### 조건 4. 필수 테스트 4종 실행 원문

명령: `npx vitest run src/app/api/admin/user-role/route.test.ts src/app/api/admin/refund/route.test.ts --reporter=verbose`
출력:
```
 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/COBIL-admin

 ✓ src/app/api/admin/user-role/route.test.ts > Admin User Role API Route > should return 401 when admin verification fails 7ms
 ✓ src/app/api/admin/user-role/route.test.ts > Admin User Role API Route > should return 400 when attempting self-demotion 2ms
 ✓ src/app/api/admin/user-role/route.test.ts > Admin User Role API Route > should return 404 when target user does not exist in Users collection 1ms
 ✓ src/app/api/admin/user-role/route.test.ts > Admin User Role API Route > should promote user to admin atomically and set custom claim { admin: true } 4ms
 ✓ src/app/api/admin/user-role/route.test.ts > Admin User Role API Route > should demote admin to user atomically and set custom claim { admin: false } 1ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > should return 401 when admin auth fails 5ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > should return 404 when payment record does not exist 1ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > 환불: 이미 refunded + 구독 EXPIRED -> 아무것도 안 바뀌고 성공 (Idempotency) 2ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > 환불: 이미 refunded + 구독 살아 있음 -> 구독만 EXPIRED 로 정상화 (Recovery) 2ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > 환불: 요청에 userId 를 넣어 보내도 결제 문서의 사용자만 만료되는지 (BOLA 방어) 2ms
 ✓ src/app/api/admin/refund/route.test.ts > Admin Refund API Route > 환불: 정상 환불 시 payments status 와 Users subscriptionStatus 를 단일 batch 로 원자적 커밋 1ms

 Test Files  2 passed (2)
      Tests  11 passed (11)
   Start at  10:53:06
   Duration  448ms (transform 88ms, setup 0ms, import 335ms, tests 30ms, environment 0ms)
```

---

## 4. 세부 확인 사항

1. **결제 문서의 사용자 ID 필드 이름**:
   - `user_id` (fallback: `userId`)
   - 결제 확인(`verify`) 라우트 및 결제 페이지 전반에서 `payment.user_id`를 사용함을 확인하고, 해당 필드를 정본으로 삼았습니다.
2. **`payments/page.tsx`에 잔존한 `subscriptionStatus` 줄 번호**:
   - **line 96**: `handleExtend` (+7일 / +30일 구독 연장 처리 로직). 환불 함수 내부의 클라이언트 쓰기는 100% 제거되었습니다.
3. **커스텀 클레임(`admin: true` / `admin: false`) 설정 이유와 방식**:
   - **이유**: `src/lib/auth/verifyAdmin.ts:60-64`는 대문자 역할(`ADMIN`, `MASTER`, `CEO`) 또는 `decodedToken.admin === true` 클레임을 요구합니다. 반면 프론트엔드 로그인 및 유저 관리 화면(6곳 이상)은 `role === 'admin'`(소문자)을 기준으로 동작합니다. 화면 호환성을 위해 `Users.role`은 소문자 `'admin'`을 유지하면서, 관리자 API 인증이 통과되도록 커스텀 클레임 `{ admin: true }`를 함께 주입합니다.
   - **방식**: Firestore의 `Admins` 및 `Users` 컬렉션 변경을 `batch.commit()`으로 원자적 성공시킨 후, `getAuth(getAdminApp()).setCustomUserClaims(targetUid, { admin: promote })`를 호출하여 안전하게 반영합니다.

---

## 5. 처리하지 못한 항목

- **없음**: PLAN.md의 모든 지시사항, 라우트 구현, UI 연동, 단위 테스트 및 하네스 검증을 완료하였습니다.

---

## 6. 작업 중 발견했으나 고치지 않은 것 (`owns` 범위 밖)

다음 파일들에서 `addDoc(collection(db, 'AdminLogs'), ...)` 클라이언트 직접 쓰기가 발견되었으나, 이번 배치 계약의 `owns` 범위 밖 파일이므로 수정하지 않고 보존하였습니다:
1. `src/components/companies/CompanyApiConfigPanel.tsx:91`
2. `src/hooks/useCobilSettings.ts:151`
3. `src/hooks/useSystemApi.ts:374, 421`

차후 해당 모듈 개편 시 `logAdminAction` 또는 전용 서버 API 경유로 전환하는 후속 배치가 권장됩니다.
