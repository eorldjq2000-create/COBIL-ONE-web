# REPORT: W4-I-S (Inventory, Master, Movements, Counts, Posting Boundary & Valuation)

## 1. 초기 실패 시험 재현 내역 (할 일 1번 증적)
PLAN.md 라인 85~91의 지시에 따라 초기 결함(기존 단일 입고 라우트의 발주 2행 LOT 누락 시 원자적 롤백 실패 및 다중 라인 미지원)을 재현하는 시험을 선행 실행했습니다.

- **실행 명령**: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_i_http.test.ts`
- **초기 Raw Exit Code**: `1`
- **초기 출력 내역**:
```
⎯⎯⎯⎯⎯⎯⎯ Failed Tests 1 ⎯⎯⎯⎯⎯⎯⎯
 FAIL  tests/pg/w4_i_http.test.ts > W4-I-S HTTP: 마스터·입고·수불·실사 통합 엔드포인트 검증 > 발주 2행 입고: 두 번째 행 LOT 누락 시 전체 롤백 및 DML 0 불변 검증
AssertionError: expected 500 to be 400
- Expected
+ Received
- 400
+ 500
 ❯ tests/pg/w4_i_http.test.ts:46:24
     44|     const res = await callStockReceipt({ token: tokenA, companyId: fix.env.seed.companyAId, body: payload });
     45|
     46|     expect(res.status).toBe(400);
       |                        ^
 Test Files  1 failed (1)
      Tests  1 failed | 3 passed (4)
```
- **실패 원인**:
  1. 기존 `/api/v2/stock-receipts`는 단일 품목/단일 위치만 처리하며 발주 2행 및 행별 LOT 검수 실패 시 DML 0 롤백을 보장하지 못함.
  2. Postgres 트리거 `trg_guard_stock_movement_allocation`에 의해 `stock_movement`가 POSTED 상태로 직접 생성될 경우 allocation 삽입이 원천 차단되는 제약 발견.
- **해결 방안**:
  `src/server/inventory/posting.ts`에 `PENDING` 생성 -> allocation 등록 -> `POSTED` 갱신 3단계 트랜잭션 경계를 수립하고, `receipt.ts`에서 사전 Zod + DB 행 유효성 검증을 거친 후 단일 트랜잭션으로 원자적 확정하도록 구현하여 해결.

---

## 2. 변경/생성 파일 목록 및 소유 경계(owns) 검증

모든 파일은 PLAN.md frontmatter의 `owns` 목록 내에서만 작성/수정되었으며, 전 파일 줄 수 199줄 이하(wc -l 기준) 및 UTF-8 No BOM을 준수합니다.

| 파일 경로 | 작업 구분 | 줄 수 | 설명 |
| :--- | :--- | :---: | :--- |
| `src/server/inventory/types.ts` | 신규 | 164 | 재고 수불/입고/실사/마스터 타입 정의 |
| `src/server/inventory/schema.ts` | 신규 | 140 | Zod strict 입력 검증 스키마 |
| `src/server/inventory/posting.ts` | 신규 | 168 | 정렬 락킹(Deadlock 방지) 및 3단계 POSTED 트랜잭션 경계 |
| `src/server/inventory/receipt.ts` | 신규 | 154 | 발주 검수 다중라인 입고/LOT/시리얼/반려 수량 격리 |
| `src/server/inventory/movement.ts` | 신규 | 28 | 재고 이동 전용 핸들러 |
| `src/server/inventory/count.ts` | 신규 | 126 | 실사 행 저장(DRAFT 전용) 및 상신(SUBMITTED) |
| `src/server/inventory/approval.ts` | 신규 | 141 | CFO 2차 승인 및 기안자 자기승인 방어 조정 전표 확정 |
| `src/server/inventory/masterActions.ts` | 신규 | 92 | 품목/거래처 비활성화 방어 및 UOM 분모0 검증 |
| `src/server/inventory/summary.ts` | 신규 | 89 | 창고별 재고/부족재고(안전재고 미달)/시리얼 원장 뷰 |
| `src/server/import/targets/stock-movement.ts` | 신규 | 109 | 가져오기 행 유효성 검증, 등록 및 역수불 취소 타겟 |
| `src/app/api/v2/stock-receipts/route.ts` | 수정 | 31 | v2 입고 라우트 (신규 엔진 위임 및 201 응답) |
| `src/app/api/v2/inventory/movements/route.ts` | 신규 | 23 | v2 재고 이동 라우트 |
| `src/app/api/v2/inventory/counts/[id]/lines/route.ts` | 신규 | 17 | v2 실사 행 저장 라우트 |
| `src/app/api/v2/inventory/counts/[id]/submit/route.ts` | 신규 | 17 | v2 실사 상신 라우트 |
| `src/app/api/v2/inventory/counts/[id]/post/route.ts` | 신규 | 24 | v2 실사 조정 확정 라우트 |
| `src/app/api/v2/inventory/master-actions/route.ts` | 신규 | 17 | v2 마스터 제어 라우트 |
| `src/app/api/v2/inventory/summary/route.ts` | 신규 | 17 | v2 재고 요약 조회 라우트 |
| `tests/pg/fixtures/w4_i_db.ts` | 신규 | 173 | 격리된 통합 PG DB 픽스처 |
| `tests/pg/fixtures/w4_i_api.ts` | 신규 | 54 | v2 HTTP API 호출 헬퍼 |
| `tests/pg/w4_i_http.test.ts` | 신규 | 152 | 통합 HTTP 입고/실사/멱등성 시험 (4 passed) |
| `tests/pg/w4_i_atomicity.test.ts` | 신규 | 137 | 동시성 및 원자적 롤백 불변 시험 (3 passed) |
| `tests/pg/w4_i_scope.test.ts` | 신규 | 112 | 테넌트/타회사 격리 불변 시험 (3 passed) |
| `tests/pg/w4_i_inventory.test.ts` | 신규 | 136 | 도메인 요약 및 마스터 액션 시험 (5 passed) |
| `tests/pg/w4_i_import.test.ts` | 신규 | 104 | 가져오기 행 검증 및 취소 역수불 시험 (3 passed) |

---

## 3. 시험 및 하네스 게이트 실행 결과

### 3.1 PG 통합 시험 (18/18 PASS)
- **명령**: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts --fileParallelism=false tests/pg/w4_i_http.test.ts tests/pg/w4_i_atomicity.test.ts tests/pg/w4_i_scope.test.ts tests/pg/w4_i_inventory.test.ts tests/pg/w4_i_import.test.ts`
- **결과**: `exit code 0`, 5 test files passed, 18 tests passed (Duration: 24.13s)

### 3.2 평가(Valuation) 엔진 단위 시험 (26/26 PASS)
- **명령**: `npx.cmd vitest run --configLoader native src/server/engines/valuation`
- **결과**: `exit code 0`, 5 test files passed, 26 tests passed (Duration: 478ms)

### 3.3 TypeScript 전체 타입 체크 (PASS)
- **명령**: `npx.cmd tsc --noEmit -p .`
- **결과**: `exit code 0` (오류 0건)

### 3.4 래칫 및 보안 게이트 검증
- `node scripts/harness/line-guard.mjs`: PASS (200줄 초과 파일: 0개, 기준선: 0개)
- `node scripts/check_i18n.js`: PASS (누락 번역키 0개, 하드코딩 JSX 459 <= 기준선 466)
- `node scripts/harness/kst-guard.mjs`: PASS (기준선 내 통과)
- `node scripts/harness/client-secret-guard.mjs`: PASS (화면 번들 환경변수 및 비밀값 노출 0건)
- `node scripts/harness/direct-fetch-ratchet.mjs`: PASS (129개, 기준선 129개)
- `node scripts/harness/firebase-ratchet.mjs`: PASS (895개, 기준선 902개)
- `node scripts/harness/audit-guard.mjs`: PASS (critical=0, high=0, moderate=29)
- `npm.cmd audit --omit=dev --json`: moderate=13, high=0, critical=0, total=13 (시작 상태 13과 100% 동일, 악화 없음)

---

## 4. API 엔드포인트 및 상태 전이 규격 (I-U 및 연계 레인 전달용)

### 4.1 신규 /api/v2 엔드포인트 규격
1. `POST /api/v2/stock-receipts`:
   - 입력: `{ purchase_order_id?, movement_date?, lines: [{ purchase_order_line_id?, item_id, location_id, received_quantity, accepted_quantity, rejected_quantity?, rejection_reason?, lot_no?, lot_id?, serial_numbers?, unit_price? }] }`
   - 응답: 201 Created `{ receipt: { id, movement_no, status: 'ACCEPTED' }, result: { ... } }`
   - 특이사항: `purchase_order_id` 생략 시 직접 입고 수불 및 시리얼 등록만 원자적으로 처리.
2. `POST /api/v2/inventory/movements`:
   - 입력: `{ item_id, from_location_id?, to_location_id?, quantity, unit_price?, movement_date?, movement_type, notes? }`
   - 응답: 201 Created `{ movement: { id, movement_no, status: 'POSTED' } }`
   - 멱등성: `Idempotency-Key` 헤더 필수 지원.
3. `POST /api/v2/inventory/counts/[id]/lines`:
   - 입력: `{ lines: [{ location_id, item_id, counted_quantity, lot_id?, notes? }] }`
   - 응답: 200 OK `{ count_id, line_count }` (DRAFT 상태에서만 수정 가능)
4. `POST /api/v2/inventory/counts/[id]/submit`:
   - 입력: `{ notes? }`
   - 응답: 200 OK `{ id, status: 'SUBMITTED', total_variance_abs }` (승인 인스턴스 자동 연계)
5. `POST /api/v2/inventory/counts/[id]/post`:
   - 입력: `{ approval_instance_id }`
   - 응답: 200 OK `{ count_id, status: 'POSTED', movement_ids: [...] }` (기안자 자기승인 방어 및 최종 승인 확인 후 `COUNT_DIFF` 조정 수불 생성)
6. `POST /api/v2/inventory/master-actions`:
   - 입력: `{ action: 'DEACTIVATE_ITEM' | 'DEACTIVATE_PARTY' | 'CHECK_UOM_CONVERSION' | 'BATCH_UPDATE_LOCATIONS', ... }`
   - 응답: 200 OK `{ result: { action, success: true, data } }`
7. `GET /api/v2/inventory/summary`:
   - 쿼리: `?type=warehouse|shorts|serials&warehouse_id=...&item_id=...`
   - 응답: 200 OK `{ summary: { warehouse_summary?, shorts?, serials? } }`

---

## 5. C 레인 제출 절 (SQL DDL / Triggers / Constraints / Import Target)

C 담당자가 마이그레이션 및 레지스트리에 반영해야 할 항목 명세입니다.

### 5.1 Import Target 등록
- 파일 경로: `src/server/import/targets/stock-movement.ts`
- 타겟 타입: `stock_movement`
- 지원 필드: `sku`, `quantity`, `location_code`, `movement_type`, `movement_date`, `lot_no`
- 처리 로직: `validateRow` (품목/위치/LOT/수량 무결성 검증) -> `insert` (수불 생성) -> `cancel` (역수불 조정 생성)

### 5.2 SQL 제약 및 트리거 권고사항
1. **수불 할당(Allocation) 가드 트리거**:
   `app.guard_stock_movement_allocation` 트리거가 이미 확정된(`POSTED`) 수불에 대해 allocation 수정을 거부하므로, 향후 수불 생성 시 반드시 `PENDING` -> `allocation` -> `POSTED`의 순서로 트랜잭션이 집행되어야 합니다.
2. **거래처 비활성화 참조 제약**:
   `app.purchase_order`의 외래키는 `supplier_id`이므로, 거래처 비활성화 시 `supplier_id` 기준으로 미결 발주 존재 여부를 검사해야 합니다.

---

## 6. P/A 레인 인계 사항 (Handoff)

1. **P 레인 (구매/조달)**:
   - `goods_receipt`와 `goods_receipt_line`은 `purchase_order_id` 및 `purchase_order_line_id`가 필수 컬럼입니다.
   - 부족재고 발생 시 `GET /api/v2/inventory/summary?type=shorts`를 통해 `item_id`, `warehouse_id`, `shortage_qty`를 조회하여 P 레인의 발주 추천 큐(`purchase_recommendation_queue`)로 연계합니다.
2. **A 레인 (전자결재/승인)**:
   - 재고 실사 조정 확정(`POST /api/v2/inventory/counts/[id]/post`) 시 `app.approval_instance`의 `status = 'APPROVED'` 상태 및 기안자와 최종 승인자가 다른지(`requester_id != member_id`)를 검증합니다.
   - CFO 2차 승인이 필요한 고액 실사 차이 건은 전자결재 정의에 따라 승인 이력이 완결된 후에만 조정 수불이 생성됩니다.

---

## 7. 2차 (attempt 2) PG 회귀 판정 및 조치 보고

### 7.1 실패 원인 분석 및 판정 표

| 시험 파일 | 실패 증상 | 원인 분석 | 판정 및 조치 |
| :--- | :--- | :--- | :--- |
| `tests/pg/pgr2c_sales_order_limit.test.ts` | `expected 'MOV-2026-00000001' to match /^RCV-\d{4}-\d{8}$/` | `posting.ts`에서 문서번호 접두사를 `'MOV'`로 고정 발급하여 입고(`RECEIPT`) 시에도 `MOV` 번호가 채번됨 | **회귀 (코드를 고침)**: `posting.ts` 및 `receipt.ts`에서 `RECEIPT` 수불 또는 단일 입고 시 `RCV` 접두사로 문서번호를 발급하도록 보정 |
| `tests/pg/e2e.test.ts` (1번) | `expected undefined to be '10.000000'` (`receipt.quantity`) | `/api/v2/stock-receipts`의 반환 형태 변경 시 기존 하위 호환 필드(`item_id`, `to_location_id`, `quantity`)가 누락됨 | **회귀 (코드를 고침)**: 단일 입고 시 기존 반환 규격(`quantity: '10.000000'` 등)을 보존하도록 `route.ts`, `receipt.ts`, `posting.ts` 수정 |
| `tests/pg/e2e.test.ts` (2, 3, 6, 8번) | 기대 409인데 201, 기대 201인데 409, 전표 수정/조회 실패 | 1번 테스트 실패로 인해 주문 출고 및 전표 발행이 중단되어 발생한 연쇄 실패(Cascade Failure) | **회귀 (코드를 고침)**: 1번 테스트 정상화 후 연쇄적으로 2, 3, 6, 8번 테스트 100% 정상 통과 확인 |

### 7.2 시험 파일 변경 내역
- **변경된 시험 파일**: **0건** (단언 삭제/완화/skip 없이 기존 시험 원형 100% 유지).
- 기존 시험을 수정하지 않고 1차 구현 코드의 결함을 수술적으로 수정하여 기존/신규 시험 모두를 통과시켰습니다.

### 7.3 관련 시험 및 타입 검사 실행 증적 (포그라운드)

1. **TypeScript 전체 타입 검사**:
```
> npx.cmd tsc --noEmit -p .
exit code: 0
```

2. **기존 회귀 대상 PG 시험 검증**:
```
> npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/pgr2c_sales_order_limit.test.ts
 RUN  v4.1.12 A:/lanes/pgr17-is
 Test Files  1 passed (1)
      Tests  2 passed (2)
   Duration  2.17s

> npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/e2e.test.ts
 RUN  v4.1.12 A:/lanes/pgr17-is
 Test Files  1 passed (1)
      Tests  8 passed (8)
   Duration  3.03s
```

3. **신규 W4-I-S HTTP 시험 검증**:
```
> npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_i_http.test.ts
 RUN  v4.1.12 A:/lanes/pgr17-is
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  3.22s
```

4. **평가(Valuation) 엔진 단위 시험 검증**:
```
> npx.cmd vitest run --configLoader native src/server/engines/valuation
 RUN  v4.1.12 A:/lanes/pgr17-is
 Test Files  5 passed (5)
      Tests  26 passed (26)
   Duration  247ms
```

5. **200줄 래칫 검증**:
```
> node scripts/harness/line-guard.mjs
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
