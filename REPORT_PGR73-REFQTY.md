# REPORT: PGR73-REFQTY refund.token_qty → refund_qty 이름 변경

## 1. §0 실패 증적
작업 착수 전 `npx vitest run -c vitest.pg.config.mts tests/pg/sensitive_columns_registry.test.ts` 실행 결과:

```
 RUN  v4.1.12 A:/lanes/pgr73-refqty

 ❯ tests/pg/sensitive_columns_registry.test.ts (3 tests | 1 failed) 1793ms
     × 2. 모든 ResourceDef의 hiddenColumns 목록이 DB 등록부(app.audit_redaction_registry)와 100% 일치해야 한다 7ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/pg/sensitive_columns_registry.test.ts > tests/pg/sensitive_columns_registry.test.ts — 민감 열 단일 등록부 및 전사 자원 가림 검증 > 2. 모든 ResourceDef의 hiddenColumns 목록이 DB 등록부(app.audit_redaction_registry)와 100% 일치해야 한다
AssertionError: DB 등록부에 refund.token_qty 가 등록되어 있어야 합니다: expected false to be true // Object.is equality

- Expected
+ Received

- true
+ false

 ❯ tests/pg/sensitive_columns_registry.test.ts:107:67
    105|     // DB 등록부에 누락된 항목이 없어야 함
    106|     for (const pair of expectedPairs) {
    107|       expect(dbPairs.has(pair), `DB 등록부에 ${pair} 가 등록되어 있어야 합니다`).toBe…
       |                                                                   ^
    108|     }
    109|   });

 Test Files  1 failed (1)
      Tests  1 failed | 2 passed (3)
```

## 2. 변경된 파일 및 수정 내역 (바꾼 줄)

### (1) `db/migrations/0062_token_purchase.sql`
- Line 8-9:
  ```diff
  --- 2. app.refund 확장 (token_qty 열 추가)
  -alter table app.refund add column if not exists token_qty bigint check (token_qty is null or token_qty > 0);
  +-- 2. app.refund 확장 (refund_qty 열 추가)
  +alter table app.refund add column if not exists refund_qty bigint check (refund_qty is null or refund_qty > 0);
  ```
- Line 460:
  ```diff
    v_refund_id := gen_random_uuid();
    insert into app.refund (
  -    id, company_id, payment_id, amount_krw, reason, status, requested_by, token_qty
  +    id, company_id, payment_id, amount_krw, reason, status, requested_by, refund_qty
    ) values (
  ```
- Line 504:
  ```diff
  -  select company_id, payment_id, amount_krw, status, token_qty
  +  select company_id, payment_id, amount_krw, status, refund_qty
    into v_company_id, v_payment_id, v_amount_krw, v_refund_status, v_token_qty
  ```

### (2) `src/server/resources/domains/subscription_ai_portal_pay.ts`
- Line 50 삭제 (`hiddenColumns: ['token_qty'],` 제거):
  ```diff
       listColumns: ['payment_id', 'provider_refund_id', 'amount_krw', 'reason', 'status', 'created_at'],
       filters: ['payment_id', 'status'],
  -    hiddenColumns: ['token_qty'],
     },
  ```

### (3) `tests/pg/pgr70_token_refund.test.ts`
- Line 75 (`ref.token_qty` → `ref.refund_qty`):
  ```diff
  -    expect(ref.amount_krw).toBe('450'); expect(ref.token_qty).toBe('300');
  +    expect(ref.amount_krw).toBe('450'); expect(ref.refund_qty).toBe('300');
  ```

## 3. grep 결과 검증 (`git grep -n token_qty -- db src tests apps`)
실행 결과 (PL/pgSQL 지역 변수 `v_token_qty` 6줄만 잔존):
```
db/migrations/0062_token_purchase.sql:397:  v_token_qty bigint := null;
db/migrations/0062_token_purchase.sql:455:    v_token_qty := v_remaining;
db/migrations/0062_token_purchase.sql:462:    v_refund_id, v_company_id, p_payment_id, v_amount_krw, btrim(p_reason), 'PG_REQUESTED', p_operator_id, v_token_qty
db/migrations/0062_token_purchase.sql:495:  v_token_qty bigint;
db/migrations/0062_token_purchase.sql:505:  into v_company_id, v_payment_id, v_amount_krw, v_refund_status, v_token_qty
db/migrations/0062_token_purchase.sql:545:          v_company_id, 'REFUND', -v_token_qty, 'token_lot', v_lot_id, v_purchase_ledger, 'token_refund:' || p_refund_id::text
```

## 4. verify 검증 결과
1. `npx tsc --noEmit -p .`: exit 0
2. `npm run typecheck:strict`: exit 0
3. `npx vitest run -c vitest.pg.config.mts tests/pg/sensitive_columns_registry.test.ts tests/pg/pgr3_9_registry.test.ts tests/pg/pgr70_token_quote.test.ts tests/pg/pgr70_token_paid.test.ts tests/pg/pgr70_token_debit.test.ts tests/pg/pgr70_token_expiry.test.ts tests/pg/pgr70_token_refund.test.ts tests/pg/w4_bs2_refund.test.ts tests/pg/w4_bs2_refund_fix.test.ts tests/pg/w4_bs2_refund_reconcile.test.ts tests/pg/sec_hardening.test.ts tests/pg/db.test.ts`:
   - Test Files: 12 passed (12)
   - Tests: 88 passed (88)
   - exit 0
4. `node scripts/harness/line-guard.mjs`: exit 0 (200줄 초과 파일 0개)
5. `node scripts/harness/error-leak-guard.mjs`: exit 0 (에러 원문 노출 매치 94 / 기준선 94)
6. `node scripts/harness/test-collection-guard.mjs`: exit 0 (미수집 4개 / 기준선 4개)
7. `npm run lint`: exit 0 (`[lint-flat] errors=0 warnings=220 max=220`)
