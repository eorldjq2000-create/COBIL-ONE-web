# S4 배치 완료 리포트: 최고관리자 판정 `Admins` 문서 이전

## 1. 수정 파일 및 라인 요약 (`owns` 대조)

| 파일 | 수정 라인 | 목적 | `owns` 포함 여부 |
|---|---|---|---|
| `firestore.rules` | 145-151 | `isSuperAdmin()` 재정의 (`.get('superAdmin', true) == true`, `isAdmin()` 선행, `Users` 미참조) | 포함 |
| `../MY-DB/firestore.rules` | 145-151 | COBIL-admin 사본과 주석 제외 코드부 100% 동일 동기화 | 포함 |
| `src/app/api/admin/user-role/route.ts` | 1-102 | `superAdmin` 선택 파싱, 본인 revoke 400 방어 가드, `batch.set`에 `superAdmin` 추가, `logAuditEvent` 신규 부착 | 포함 |
| `src/app/api/admin/user-role/route.test.ts` | 1-160 | `logAuditEvent` 목 보강, `batch.set` 단언 갱신, 8개 케이스 전원 통과 검증 | 포함 |
| `REPORT_S4_SUPERADMIN.md` | 신규 생성 | S4 완료 리포트 및 완료조건 1~11 실측 증명 | 포함 |

*`owns` 목록 외의 파일은 전혀 수정되지 않았습니다.*

---

## 2. 완료 조건 실측 증명

### 1) 기본값 `true` 확인 및 `isSuperAdmin()` 전문 인용
```firestore
    // 관리팀 팀장(최고관리자) — Admins 문서 내 superAdmin 판정 (기본값 true)
    // isAdmin() 단축 평가로 Admins 문서 존재 선행 확인 (Users 문서 미참조)
    function isSuperAdmin() {
      return isAdmin()
        && get(/databases/$(database)/documents/Admins/$(request.auth.uid))
             .data.get('superAdmin', true) == true;
    }
```
- `.data.get('superAdmin', true) == true`로 지정되어 필드가 없는 기존 관리자 계정도 즉시 `true`로 판정되어 회귀 잠김이 발생하지 않습니다.

### 2) `Users` 문서 미참조 증명
- 바뀐 함수 내부에는 `getUserProfile()` 및 `permission_level` 호출/참조가 완전히 제거되었습니다.
- `Users` 문서가 없거나 `permission_level` 필드가 누락된 관리자 계정도 안전하게 통과합니다.

### 3) `isAdmin()` 선행 단축 평가 증명
- `isAdmin()` (`exists(/databases/$(database)/documents/Admins/$(request.auth.uid))`)이 논리 연산자 `&&`의 좌항에 위치합니다.
- 관리자가 아닌 유저는 `isAdmin()`이 `false`로 평가되어 우항의 `get(...)` 호출을 시도하지 않고 즉시 거부됩니다.

### 4) 양쪽 사본 동일성 검증 (`rules-parity.mjs`)
- **COBIL-admin**:
```
$ node scripts/harness/rules-parity.mjs
[Rules Parity] PASS: firestore.rules 두 사본이 일치합니다. (코드부 515줄)
Exit Code: 0
```
- **MY-DB**:
```
$ cd ../MY-DB && node scripts/harness/rules-parity.mjs
[Rules Parity] PASS: firestore.rules 두 사본이 일치합니다. (코드부 515줄)
Exit Code: 0
```

### 5) 테스트 1·2 양방향 검증 (`superAdmin` 미지정 vs `superAdmin: false`)
- `superAdmin` 미지정: `mockBatchSet`에 `{ email: 'target@cobil.kr', superAdmin: true, created_at: 'MOCK_SERVER_TIMESTAMP' }` 전달 확인 (PASS)
- `superAdmin: false`: `mockBatchSet`에 `{ email: 'target2@cobil.kr', superAdmin: false, created_at: 'MOCK_SERVER_TIMESTAMP' }` 전달 확인 (PASS)

### 6) 테스트 4 검증: 자기 자신에게 `superAdmin: false` 적용 시 400 반환
```typescript
it('should return 400 when attempting to revoke own superAdmin privilege', async () => {
  vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_my_uid', email: 'admin@cobil.kr', role: 'ADMIN', sessionToken: 'token123' });
  const req = new NextRequest('http://localhost:3000/api/admin/user-role', {
    method: 'POST',
    body: JSON.stringify({ targetUid: 'admin_my_uid', promote: true, superAdmin: false })
  });
  const res = await POST(req);
  expect(res.status).toBe(400);
  const body = await res.json();
  expect(body.error).toContain('Cannot revoke your own superAdmin privilege');
});
```
- 실행 결과: PASS (Exit Code: 0)

### 7) 기존 테스트 무손상 및 케이스 전원 통과
`npx vitest run src/app/api/admin/user-role/route.test.ts --reporter=verbose` 실행 결과:
```
 RUN  v4.1.10 C:/Users/cs376/안티그래비티/코빌원/COBIL-admin

 ✓ src/app/api/admin/user-role/route.test.ts > Admin User Role API Route > should return 401 when admin verification fails 6ms
 ✓ src/app/api/admin/user-role/route.test.ts > Admin User Role API Route > should return 400 when attempting self-demotion 1ms
 ✓ src/app/api/admin/user-role/route.test.ts > Admin User Role API Route > should return 400 when attempting to revoke own superAdmin privilege 1ms
 ✓ src/app/api/admin/user-role/route.test.ts > Admin User Role API Route > should return 404 when target user does not exist in Users collection 1ms
 ✓ src/app/api/admin/user-role/route.test.ts > Admin User Role API Route > should promote user to admin atomically and set custom claim { admin: true } 4ms
 ✓ src/app/api/admin/user-role/route.test.ts > Admin User Role API Route > should promote user with explicit superAdmin: false 1ms
 ✓ src/app/api/admin/user-role/route.test.ts > Admin User Role API Route > should promote user with explicit superAdmin: true 1ms
 ✓ src/app/api/admin/user-role/route.test.ts > Admin User Role API Route > should demote admin to user atomically and set custom claim { admin: false } 1ms

 Test Files  1 passed (1)
      Tests  8 passed (8)
```

### 8) 감사 로그 (`superAdmin` 값 포함) 인용
`src/app/api/admin/user-role/route.ts:59-70`:
```typescript
    // 7. Audit Logging
    await logAuditEvent(
      promote ? 'ADMIN_PROMOTED' : 'ADMIN_DEMOTED',
      adminSession,
      {
        targetUid,
        targetEmail,
        promote,
        superAdmin: promote ? isSuper : false,
      }
    );
```

### 9) 호출부 (`owns` 밖 무수정 유지)
`grep -rn "api/admin/user-role" src` 실행 결과:
```
src/app/admin-team/page.tsx:82:      const response = await fetch('/api/admin/user-role', {
src/app/api/admin/user-role/route.test.ts:55:    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'user_1', promote: true }) });
src/app/api/admin/user-role/route.test.ts:62:    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'admin_my_uid', promote: false }) });
src/app/api/admin/user-role/route.test.ts:73:    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'admin_my_uid', promote: true, superAdmin: false }) });
src/app/api/admin/user-role/route.test.ts:84:    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'non_existent_uid', promote: true }) });
src/app/api/admin/user-role/route.test.ts:95:    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'target_uid_1', promote: true }) });
src/app/api/admin/user-role/route.test.ts:116:    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'target_uid_2', promote: true, superAdmin: false }) });
src/app/api/admin/user-role/route.test.ts:130:    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'target_uid_3', promote: true, superAdmin: true }) });
src/app/api/admin/user-role/route.test.ts:145:    const req = new NextRequest('http://localhost:3000/api/admin/user-role', { method: 'POST', body: JSON.stringify({ targetUid: 'other_admin_uid', promote: false }) });
src/app/users/page.tsx:280:                                  const response = await fetch('/api/admin/user-role', {
```
- 호출부인 `src/app/admin-team/page.tsx` 및 `src/app/users/page.tsx`는 `owns` 외 파일이므로 전혀 수정하지 않았으며, `superAdmin`이 선택 필드이므로 기존 호출은 기본값(`true`)으로 정상 작동합니다.

### 10) 게이트 통과 결과 (COBIL-admin 6게이트 / MY-DB 11게이트)
- **COBIL-admin (6/6 PASS)**:
```
========================================
             Harness Results            
========================================
최종 결과: 6/6 통과

| 순서 | 게이트명 | 실행 명령 | Exit Code | 소요 시간 | 결과 |
|---|---|---|---|---|---|
| 1 | typecheck | `npm run typecheck` | 0 | 10.32s | PASS |
| 2 | line-guard | `node scripts/harness/line-guard.mjs` | 0 | 0.20s | PASS |
| 3 | test | `npm run test` | 0 | 2.89s | PASS |
| 4 | coverage | `npx vitest run --coverage` | 0 | 5.69s | PASS |
| 5 | build | `npm run build` | 0 | 21.25s | PASS |
| 6 | rules-parity | `node scripts/harness/rules-parity.mjs` | 0 | 0.11s | PASS |

모든 게이트 통과 (exit code 0)
```

- **MY-DB (11/11 PASS)**:
```
========================================
              하네스 결과 요약           
========================================
게이트                결과      소요
----------------------------------------
lint               PASS     19.9s
typecheck          PASS     18.3s
typecheck:strict   PASS     17.5s
i18n               PASS      1.9s
line-guard         PASS      1.3s
audit              PASS      4.3s
coverage           PASS     42.3s
build              PASS     41.0s
secret             PASS     45.9s
api-smoke          PASS      0.5s
rules-parity       PASS      0.2s
----------------------------------------
11/11 통과 — PASS (총 소요시간: 46.1s)
========================================
```

### 11) `owns` 밖 무손상 확인
- **COBIL-admin `git status --short`**:
```
 M AGENTS.md
 M PLAN.md
 M firestore.rules
 M src/app/api/admin/user-role/route.test.ts
 M src/app/api/admin/user-role/route.ts
?? .agents/rules/common-security.md
?? .handoff-snapshot.json
?? PLAN_C4_SAVED.md
?? PLAN_PUSH_SAVED.md
?? REPORT_PUSH.md
?? REPORT_S4_SUPERADMIN.md
?? _batch/
?? src/app/api/admin/update-subscription/route.test.ts
?? src/app/api/cron/expire-subscriptions/route.test.ts
?? src/app/api/subscriptions/credit/route.test.ts
```
- **MY-DB `git -C ../MY-DB status --short`**:
```
 M PLAN.md
 M firestore.rules
?? .agents/rules/common-security.md
?? .handoff-bom-stripped.log
?? .handoff-snapshot.json
?? B0_agy_stderr.txt
?? B0_agy_stderr2.txt
?? B0_agy_stderr3.txt
?? B0_agy_stdout.txt
?? B0_agy_stdout2.txt
?? B0_agy_stdout3.txt
?? B0_prompt.txt
?? B0_prompt2.txt
?? B0_prompt3.txt
?? B3_agy_stderr.txt
?? B3_agy_stdout.txt
?? N2-push-main/
?? PLAN_API_HARDENING.md
?? PLAN_APPROVAL_POLICY_SERVER_ENFORCEMENT.md
?? PLAN_ARIA.md
?? PLAN_COMMIT_PUSH_5ENGINES.md
?? PLAN_COMMIT_PUSH_APPROVAL_POLICY.md
?? PLAN_COMMIT_PUSH_I18N_29KEYS.md
?? PLAN_COMMIT_PUSH_MULTICURRENCY.md
?? PLAN_CRYPTO.md
?? PLAN_DEPENDABOT.md
?? PLAN_DEPLOY_ALL_APPROVED.md
?? PLAN_DYNAMIC_CLASSIFY.md
?? PLAN_ENV_SECRET_REQUIRED_REVERT.md
?? PLAN_FETCH_TIMEOUT_FINAL.md
?? PLAN_FIX_FINANCE_ROUTE_AUTH_CONSISTENCY.md
?? PLAN_FOLLOWUP.md
?? PLAN_I18N_MISSING_29_KEYS.md
?? PLAN_INFRA.md
?? PLAN_LOGIN_SESSION_FAIL_UX.md
?? PLAN_MFA.md
?? PLAN_MFA_BACKUP_CODES.md
?? PLAN_MFA_CROSS_TAB_GATE.md
?? PLAN_MFA_EMAIL_RECOVERY.md
?? PLAN_MFA_LOGIN_RECOVERY.md
?? PLAN_MFA_MODAL_LAYOUT_AND_REAUTH_TODO.md
?? PLAN_MFA_MODAL_SCOPE_FIX.md
?? PLAN_MFA_RECOVERY_DEBUG_LOG.md
?? PLAN_MFA_RECOVERY_JOIN_COMPANY_RACE_FIX.md
?? PLAN_MFA_RECOVERY_REDIRECT_FIX.md
?? PLAN_MFA_REDIRECT_LOOP_FIX.md
?? PLAN_MFA_RENAME_AND_RECOVERY_FIX.md
?? PLAN_MFA_RESET_AND_KEYPAD.md
?? PLAN_MFA_SECURITY_FIX.md
?? PLAN_MFA_TEST_MOCK_FIX.md
?? PLAN_OG_IMAGE_FIX.md
?? PLAN_POLICY.md
?? PLAN_QMS_DATA_INTEGRITY.md
?? PLAN_QMS_LOGIC.md
?? PLAN_RATELIMIT_ONLY.md
?? PLAN_REMAINING.md
?? PLAN_RESTORE_ROUTES.md
?? PLAN_RETENTION.md
?? PLAN_SECURITY.md
?? PLAN_SEO_DOMAIN_FIX.md
?? PLAN_SESSION_RATELIMIT_FIX.md
?? PLAN_URGENT_ENV_CRASH_FIX.md
?? PLAN_WORM_ARCHIVE.md
?? S2_agy_stderr.txt
?? S2_agy_stdout.txt
?? _batch_B3_APICFG.md
?? _batch_PLAN_PREV_SAVED.md
?? _batch_S2_RULESYNC.md
?? _prod_batches/CO-P1_PLAN.md
?? _prod_batches/N2-push-main/
?? _prod_batches/P1/
?? _prod_batches/REPORT_CO-P1.md
?? scripts/check_line_counts.js
```
- MY-DB에서는 오직 `firestore.rules` 외 어떤 코드 파일도 변경되지 않았습니다.

---

## 3. 트레이드오프 및 설계 명시 사항

1. **`batch.set` 덮어쓰기 동작 트레이드오프**:
   - `route.ts`의 `batch.set(adminDocRef, ...)`은 `merge: true` 없이 문서를 덮어씁니다.
   - 따라서 의도적으로 `superAdmin: false`로 설정했던 관리자를 추후 `promote: true`로 재승격할 경우 기본값인 `superAdmin: true`로 초기화됩니다.
   - 이는 `created_at` 필드 갱신 등 기존 동작 회귀를 방지하기 위한 의도된 설계입니다. 등급을 유지하려면 재승격 대신 `superAdmin` 필드를 명시적으로 지정하여 호출해야 합니다.

2. **규칙 정적 검토 확인 (§4)**:
   - 환경 내 Java 미설치로 인해 Firestore 에뮬레이터를 실행할 수 없으므로, 규칙 변경은 정적 코드 분석과 parity 검사(`rules-parity.mjs`)를 통해서만 확인되었습니다. 배포 후 실제 운영 환경에서 최고관리자 및 일반관리자 권한 동작에 대한 실동작 확인이 필요합니다.

3. **`create-company` 역할 이름 중복 분리**:
   - 고객사 대표에게 `role: "master"` 및 `permission_level: 99`를 부여하는 도메인 로직은 이번 S4 배치에서 건드리지 않고 의도대로 유지되었으며, 역할 명칭 분리는 후속 별도 배치 과제로 남깁니다.

4. **처리하지 못한 항목 (하지 못한 것)**:
   - 없음 (계약된 모든 작업 항목 및 11개 완료 조건 충족).