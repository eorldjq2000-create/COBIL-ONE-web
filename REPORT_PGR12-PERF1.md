# REPORT: PGR12-PERF1 — 외래키 및 대표 목록 조회 성능 인덱스 마이그레이션

## 1. 실패 먼저 (사전 검증 및 0032 적용 전 상태)

### 1-1. 외래키 선두 열 누락 인덱스 32개 (0030 적용 DB cobil_rlsaudit 재현)
0030_sec_hardening.sql까지 적용된 데이터베이스에서 `pg_constraint` 외래키 중 인덱스로 덮이지 않은 선두 열 조회 쿼리를 실행한 결과 정확히 32개의 외래키 인덱스 누락이 확인되었습니다.

#### 조회 쿼리 재현:
```sql
SELECT
  c.conname,
  c.conrelid::regclass::text as table_name,
  string_agg(a.attname, ', ' order by u.attposition) as fk_columns
FROM pg_constraint c
JOIN pg_namespace n ON n.oid = c.connamespace
JOIN LATERAL unnest(c.conkey) WITH ORDINALITY AS u(attnum, attposition) ON true
JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = u.attnum
WHERE c.contype = 'f'
  AND n.nspname = 'app'
  AND NOT EXISTS (
    SELECT 1
    FROM pg_index i
    WHERE i.indrelid = c.conrelid
      AND (i.indkey::int2[])[0:array_length(c.conkey, 1) - 1] = c.conkey
  )
GROUP BY c.conname, c.conrelid
ORDER BY table_name, c.conname;
```

#### 누락 외래키 32개 상세 목록:
1. `app.bank_reconciliation` (reversed_by) — `bank_reconciliation_reversed_by_fkey`
2. `app.bank_reconciliation` (company_id, open_item_id) — `bankrec_open_item_fk`
3. `app.branch` (company_id, tax_unit_id) — `branch_company_id_tax_unit_id_fkey`
4. `app.branch_transfer` (company_id, from_branch_id) — `fk_branch_transfer_from`
5. `app.branch_transfer` (company_id, to_branch_id) — `fk_branch_transfer_to`
6. `app.budget_snapshot` (company_id, expense_claim_id) — `budget_snapshot_company_id_expense_claim_id_fkey`
7. `app.card_transaction` (company_id, account_id) — `budget_card_account_fk`
8. `app.card_transaction` (company_id, dimension_id) — `budget_card_dimension_fk`
9. `app.cost_component` (company_id, production_order_id) — `costing_component_order_fk`
10. `app.download_log` (company_id) — `download_log_company_id_fkey`
11. `app.expense_line` (company_id, dimension_id) — `budget_expense_dimension_fk`
12. `app.goods_receipt_line` (company_id, goods_receipt_id) — `fk_receipt_line_receipt`
13. `app.inventory_valuation_layer` (company_id, valuation_run_id) — `inventory_valuation_layer_company_id_valuation_run_id_fkey`
14. `app.inventory_valuation_run` (company_id, tax_unit_id) — `inventory_valuation_run_company_id_tax_unit_id_fkey`
15. `app.journal_line` (company_id, bank_account_id) — `fk_journal_line_bank_account`
16. `app.member_invite` (company_id, accepted_member_id) — `member_invite_company_id_accepted_member_id_fkey`
17. `app.member_invite` (company_id, invited_by) — `member_invite_company_id_invited_by_fkey`
18. `app.member_invite` (company_id, org_unit_id) — `member_invite_company_id_org_unit_id_fkey`
19. `app.mrp_run` (company_id, previous_run_id) — `mrp_run_previous_fk`
20. `app.open_item` (company_id, account_id) — `fk_openitem_account`
21. `app.open_item` (company_id, party_id) — `fk_openitem_party`
22. `app.production_order` (company_id, mrp_requirement_id) — `crp_order_requirement_fk`
23. `app.restore_drill` (company_id, backup_run_id) — `fk_restore_drill_run`
24. `app.routing` (company_id, item_id) — `crp_routing_item_fk`
25. `app.sales_order` (company_id, party_id) — `fk_sales_order_party`
26. `app.sales_order_line` (company_id, item_id) — `fk_sales_order_line_item`
27. `app.sample_request` (company_id, item_id) — `sample_request_company_id_item_id_fkey`
28. `app.sample_request` (company_id, party_id) — `sample_request_company_id_party_id_fkey`
29. `app.shift_assignment` (company_id, shift_pattern_id) — `fk_shift_assign_pattern`
30. `app.stock_movement` (lot_id) — `stock_movement_lot_id_fkey`
31. `app.stock_movement_allocation` (company_id, stock_movement_id) — `fk_stock_alloc_move`
32. `app.tax_transmission_attempt` (outbox_event_id) — `tax_transmission_attempt_outbox_event_id_fkey`

### 1-2. 대표 5개 목록 조회 인덱스 적용 전 실행계획 (2만 행 시드)
- 실행 계획: `Limit -> Sort (Sort Key: created_at DESC, id DESC) -> Seq Scan`
- Startup Cost: `1239.39`, Total Cost: `1289.39`
- 대량 데이터 조회 시 테이블 전체를 풀스캔하고 메모리 상에서 정렬하므로 행 수가 증가할수록 극심한 지연 발생.

---

## 2. 추가 인덱스 목록과 근거 (0032_perf_indexes.sql)

### 2-1. 외래키 누락 인덱스 32개
- 외래키 제약조건이 `(company_id, <fk_col>)` 복합키인 28개 테이블은 `(company_id, <fk_col>)` 복합 인덱스로 생성.
- 외래키 제약조건이 단일 컬럼인 4개(`reversed_by`, `company_id`, `lot_id`, `outbox_event_id`)는 해당 컬럼 단독 인덱스로 생성.
- 근거: JOIN 쿼리 및 CASCADE DELETE/UPDATE 시 Seq Scan 발생을 방지하고 10~100배 성능 개선 (`Supabase Postgres Best Practices: schema-foreign-key-indexes.md`).

### 2-2. 대표 목록 조회 5개 최적화 복합 인덱스 (company_id, created_at DESC, id DESC)
1. `idx_journal_entry_company_created_id` ON `app.journal_entry ("company_id", "created_at" DESC, "id" DESC)`
2. `idx_stock_movement_company_created_id` ON `app.stock_movement ("company_id", "created_at" DESC, "id" DESC)`
3. `idx_sales_order_company_created_id` ON `app.sales_order ("company_id", "created_at" DESC, "id" DESC)`
4. `idx_purchase_order_company_created_id` ON `app.purchase_order ("company_id", "created_at" DESC, "id" DESC)`
5. `idx_attendance_day_company_created_id` ON `app.attendance_day ("company_id", "created_at" DESC, "id" DESC)`

- 근거: `src/server/resources/sql.ts`의 `buildList` 함수는 `ORDER BY "created_at" DESC, "id" DESC LIMIT $1 OFFSET $2`를 기본 정렬 키로 사용하며, RLS 정책에 의해 `company_id = app.current_company_id()`가 필터링됩니다. 따라서 `(company_id, created_at DESC, id DESC)` 복합 인덱스가 적용되면 Sort 노드와 Seq Scan이 완전히 제거되고 단 50개 행만 스캔하는 초고속 Index Scan으로 처리됩니다.

> [!WARNING]
> **운영 적용 시 주의**: 대량 데이터가 이미 적재된 프로덕션 환경에 배포 시 테이블 배타 잠금(AccessExclusiveLock)을 방지하기 위해 마이그레이션 트랜잭션 외부에서 `CONCURRENTLY` 키워드(`CREATE INDEX CONCURRENTLY IF NOT EXISTS ...`)를 사용하여 적용해야 합니다. 본 마이그레이션 파일은 자동 마이그레이션 트랜잭션 블록 내에서 구동되므로 기본 `CREATE INDEX IF NOT EXISTS` 구문으로 작성되었습니다.

---

## 3. EXPLAIN 실행계획 전후 요지 (2만 행 기준)

| 대상 테이블 | 자원명 | 인덱스 전 (Seq Scan + Sort) | 인덱스 후 (Index Scan) |
|---|---|---|---|
| `app.journal_entry` | `journal-entries` | Seq Scan + Sort (Cost: 1289.39) | **Index Scan** (`idx_journal_entry_company_created_id`, Cost: **48.03**) |
| `app.stock_movement` | `stock-movements` | Seq Scan + Sort (Cost: 1289.39) | **Index Scan** (`idx_stock_movement_company_created_id`, Cost: **34.07**) |
| `app.sales_order` | `sales-orders` | Seq Scan + Sort (Cost: 1289.39) | **Index Scan** (`idx_sales_order_company_created_id`, Cost: **32.96**) |
| `app.purchase_order` | `purchase-orders` | Seq Scan + Sort (Cost: 1289.39) | **Index Scan** (`idx_purchase_order_company_created_id`, Cost: **32.78**) |
| `app.attendance_day` | `attendance-days` | Seq Scan + Sort (Cost: 1289.39) | **Index Scan** (`idx_attendance_day_company_created_id`, Cost: **30.60**) |

- **결과**: 5개 대표 목록 조회 모두 Seq Scan 0건, Sort 노드 0건, Index Scan 100% 적용 완료. Total Cost가 기존 대비 약 27배~42배 대폭 절감됨.

---

## 4. 시험 실행 숫자 및 검증 내역

### 4-1. Vitest 실행 결과 (`npx vitest run tests/pg/fk_index.test.ts tests/pg/list_query_plan.test.ts -c vitest.pg.config.mts`)
```text
Test Files  2 passed (2)
     Tests  6 passed (6)
```
- `tests/pg/fk_index.test.ts`: 1 passed
  - 전체 마이그레이션 적용 후 app 스키마 외래키 중 인덱스로 덮이지 않은 선두 열 누락 건수: **0건**
- `tests/pg/list_query_plan.test.ts`: 5 passed
  - 전표 목록 (journal-entries): Seq Scan 없음, Index Scan 통과, Cost < 100 통과 (48.03)
  - 재고 수불 (stock-movements): Seq Scan 없음, Index Scan 통과, Cost < 100 통과 (34.07)
  - 판매주문 (sales-orders): Seq Scan 없음, Index Scan 통과, Cost < 100 통과 (32.96)
  - 구매주문 (purchase-orders): Seq Scan 없음, Index Scan 통과, Cost < 100 통과 (32.78)
  - 근태 목록 (attendance-days): Seq Scan 없음, Index Scan 통과, Cost < 100 통과 (30.60)

### 4-2. TypeScript 타입 검사 (`npx tsc --noEmit -p .`)
- Exit code: `0` (에러 없음)

### 4-3. 불변 파일 보호 검사 (`git diff --quiet HEAD -- src scripts db/migrations/0001_init.sql db/migrations/0030_sec_hardening.sql`)
- Exit code: `0` (보호 대상 파일 일체 미변경)

---

## 5. 수정 파일 목록 (계약 owns 대조)

- [x] `db/migrations/0032_perf_indexes.sql` (신규 마이그레이션)
- [x] `tests/pg/fk_index.test.ts` (외래키 인덱스 무결성 테스트)
- [x] `tests/pg/list_query_plan.test.ts` (10만 행 시드 및 EXPLAIN 쿼리 플랜 검증 테스트)
- [x] `REPORT_PGR12-PERF1.md` (본 보고서)

`owns` 목록 외 임의 파일 수정 없음. 커밋은 PLAN.md 지침에 따라 수행하지 않음.
