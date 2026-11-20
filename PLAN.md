---
intent: "PGR144-ABCPO: ERP 참조 분석의 최선안으로 두 약점을 고친다. ① ABC 분석(src/lib/analytics/abcEngine.ts:34-45)은 자기 포함 누적을 반올림해 판정해 단일 품목이 C, 85% 1위 품목이 B 가 된다 — Business Central Item ABC Analysis 처럼 '그 품목 직전까지의 누적'으로 판정하고, 매출이 같은 품목은 같은 등급을 준다. ② PG 입고(src/server/inventory/receipt.ts executeStockReceipt)는 발주 헤더 상태를 바꾸지 않아 발주가 ISSUED 에 머물고, 초안(DRAFT)·입고 완료(RECEIVED) 발주에도 입고가 된다 — Odoo purchase_stock _compute_receipt_status 처럼 입고 합격 수량 합으로 PARTIALLY_RECEIVED/RECEIVED 를 매번 다시 계산하고, 입고는 ISSUED·PARTIALLY_RECEIVED 발주에만 받는다"
risk: medium
base: 78b04063
bundle: "참조 분석 보완 2건 묶음 — owns 가 겹치지 않는 S 수정 둘을 한 계약·한 push 로 보낸다"
owns:
  - src/lib/analytics/abcEngine.ts
  - src/lib/analytics/abcEngine.test.ts
  - src/server/inventory/receipt.ts
  - src/server/inventory/poReceiptStatus.ts
  - tests/pg/pgr144_po_receipt_status.test.ts
  - REPORT.md
owns_source: "클로드·서브에이전트 확인(78b04063, 11-20). calculateAbcClassification 호출부: src/server/analytics/abc.ts:45, src/app/[lang]/analytics/bi/components/BiContent.tsx:64, src/server/analytics/parity.test.ts:68, tests/pg/fixtures/pgr7_kpi_legacy.ts:40. 옛 src/app/api/analytics/abc/route.ts 는 엔진을 쓰지 않고 UI 호출부가 0건이라 이 계약에서 건드리지 않는다. 참조: _research/erp_ref/src/bcapps/src/Layers/W1/BaseApp/Inventory/Reports/ItemABCAnalysis.Report.al:364-377(오름차순 누적이 C%·B+C% 를 처음 넘는 품목의 매출을 경계 금액으로 잡고, 금액이 경계 이상이면 그 등급 — 내림차순으로 보면 직전 누적이 80% 미만이면 A, 95% 미만이면 B, 같은 금액은 같은 등급). executeStockReceipt 호출부는 src/app/api/v2/stock-receipts/route.ts:13 하나(defineRoute 트랜잭션 안, 발주 헤더는 receipt.ts:99 FOR UPDATE). 발주 상태 값은 db/migrations/0001_init.sql:633 CHECK(DRAFT·ISSUED·PARTIALLY_RECEIVED·RECEIVED·CANCELLED), 헤더 UPDATE 형식은 src/server/purchasing/order.ts:167-172 closeOrder. 입고를 부르는 시험 픽스처의 발주는 ISSUED(tests/pg/fixtures/w4_i_db.ts:110, 줄1 수량 100·줄2 수량 50)"
tests_checked:
  - "ABC: src/server/analytics/parity.test.ts:66-76(80/15/5 → A/B/C) 는 새 규칙에서도 같다(둘째 직전 80% → B, 셋째 직전 95% → C). tests/pg/pgr7_kpi_products_abc.test.ts 는 옛·새 경로가 같은 엔진이라 함께 바뀐다. tests/pg/w4_d_u3_bi.test.ts:74-81 는 A/B/C 중 하나만 본다. src/app/api/analytics/abc/route.test.ts 는 엔진을 안 쓰는 옛 라우트라 무관. src/hooks/__tests__/fu5TaxVatAssets.test.ts:131 은 fetch 주소만 본다"
  - "발주: tests/pg/pgr122_cancelled_po_receipt.test.ts:45-47 은 CANCELLED 발주에 409 PURCHASE_ORDER_CANCELLED 를 단언 — CANCELLED 검사를 새 검사보다 먼저 두어 그대로 통과. tests/pg/w4_i_http.test.ts:23·59 는 ISSUED 픽스처 발주에 10·5 씩 입고(잔량 안) — PARTIALLY_RECEIVED 가 되어도 계속 입고된다. 발주 status 를 ISSUED 로 단언하는 시험은 없다(grep)"
verify: npx vitest run src/lib/analytics/abcEngine.test.ts src/server/analytics/parity.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pgr144_po_receipt_status.test.ts tests/pg/pgr122_cancelled_po_receipt.test.ts tests/pg/w4_i_http.test.ts tests/pg/pgr7_kpi_products_abc.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR144-ABCPO — ABC 등급 경계(BC 방식)·발주 입고 상태(Odoo 방식)

## 할 일

### §1 ABC 실패하는 시험 먼저 — 새 파일 `src/lib/analytics/abcEngine.test.ts`

```ts
import { describe, expect, it } from 'vitest';
import { calculateAbcClassification, type ProductSalesMargin } from './abcEngine';

const p = (id: string, sales: number): ProductSalesMargin => ({
  product_id: id, product_name: id, sales_amount: sales, cost_amount: 0, margin_amount: sales, margin_rate: 100,
});
const classes = (list: ProductSalesMargin[]) => calculateAbcClassification(list).map((r) => r.abc_class);

describe('PGR144 ABC 등급 — 직전 누적 기준(Business Central Item ABC Analysis)', () => {
  it('단일 품목은 A', () => {
    expect(classes([p('X', 1000)])).toEqual(['A']);
  });
  it('1위가 전체의 85% 이면 1위 A, 2위 B', () => {
    expect(classes([p('X', 85), p('Y', 15)])).toEqual(['A', 'B']);
  });
  it('80/15/5 는 A/B/C', () => {
    expect(classes([p('X', 80), p('Y', 15), p('Z', 5)])).toEqual(['A', 'B', 'C']);
  });
  it('직전 누적이 정확히 80% 인 품목은 B, 정확히 95% 인 품목은 C', () => {
    expect(classes([p('W', 40), p('X', 40), p('Y', 15), p('Z', 5)])).toEqual(['A', 'A', 'B', 'C']);
  });
  it('직전 누적 94% 인 마지막 품목은 B (100000/17500/7500)', () => {
    expect(classes([p('X', 100000), p('Y', 17500), p('Z', 7500)])).toEqual(['A', 'B', 'B']);
  });
  it('반올림으로 80.4% 가 80 으로 바뀌어 다음 품목이 A 가 되지 않는다', () => {
    expect(classes([p('X', 804), p('Y', 196)])).toEqual(['A', 'B']);
  });
  it('매출이 같은 품목은 정렬 위치와 관계없이 같은 등급', () => {
    expect(classes([p('A1', 10), p('B1', 70), p('C1', 10), p('D1', 10)])).toEqual(['A', 'A', 'A', 'A']);
  });
  it('매출 합이 0 이면 빈 배열', () => {
    expect(calculateAbcClassification([p('X', 0), p('Y', 0)])).toEqual([]);
  });
  it('cumulative_sales_ratio 는 지금처럼 자기 포함 누적의 반올림 정수', () => {
    const res = calculateAbcClassification([p('X', 80), p('Y', 15), p('Z', 5)]);
    expect(res.map((r) => r.cumulative_sales_ratio)).toEqual([80, 95, 100]);
  });
});
```
- 이 상태로 verify 의 첫 vitest 를 돌려 '단일 품목은 A'·'1위가 전체의 85%'·'직전 누적 94%'·'반올림'·'매출이 같은' 이 실패하는지 먼저 본다.

### §2 ABC 엔진 — `src/lib/analytics/abcEngine.ts`

- :19-24 주석 블록을 아래로 바꾼다:
```ts
/**
 * 제품 매출액 파레토 누적 기반 ABC 등급 분류 엔진(Business Central Item ABC Analysis 와 같은 기준)
 * - 매출 내림차순으로 놓고, 그 품목 "직전까지의" 누적 매출 비율이 ABC_A_LIMIT 미만이면 A, ABC_B_LIMIT 미만이면 B, 나머지 C
 *   (누적이 경계에 처음 닿는 품목까지 그 등급 — 단일 품목은 A)
 * - 매출이 같은 품목은 같은 등급(정렬 위치로 등급이 갈리지 않게)
 * - 비교는 정수 곱셈(before*100 < limit*total)이라 반올림 오차가 없다
 */
export const ABC_A_LIMIT = 80
export const ABC_B_LIMIT = 95
```
- :34-45 를 아래로 바꾼다(:47-54 의 return 객체는 그대로):
```ts
  let cumulativeSales = 0
  let prevSales: number | null = null
  let prevClass: AbcClassificationResult['abc_class'] = 'A'

  return sorted.map((p) => {
    const before = cumulativeSales
    cumulativeSales += p.sales_amount
    const cumulativeRatio = Math.round((cumulativeSales / totalSales) * 100)

    let abcClass: AbcClassificationResult['abc_class'] = 'C'
    if (before * 100 < ABC_A_LIMIT * totalSales) {
      abcClass = 'A'
    } else if (before * 100 < ABC_B_LIMIT * totalSales) {
      abcClass = 'B'
    }
    if (prevSales !== null && p.sales_amount === prevSales) {
      abcClass = prevClass
    }
    prevSales = p.sales_amount
    prevClass = abcClass
```
- 함수 이름·인자·반환 형식(:1-17 인터페이스)은 바꾸지 않는다.

### §3 발주 입고 상태 실패하는 시험 먼저 — 새 파일 `tests/pg/pgr144_po_receipt_status.test.ts`

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupInventoryTestDb, teardownInventoryTestDb, InventoryTestFixture } from './fixtures/w4_i_db';
import { createTestToken, callStockReceipt } from './fixtures/w4_i_api';

// PGR144: 입고가 발주 헤더 상태를 입고 합격 수량 합으로 다시 계산한다(Odoo purchase_stock _compute_receipt_status 기준).
// 입고는 ISSUED·PARTIALLY_RECEIVED 발주에만 받는다. 시험은 순서대로 같은 발주(줄1 100, 줄2 50 LOT 품목)를 쓴다.
describe('PGR144 발주 입고 상태', () => {
  let fix: InventoryTestFixture;
  let token: string;

  beforeAll(async () => {
    fix = await setupInventoryTestDb('pgr144_po_status');
    token = await createTestToken(fix.env.seed.userAId, { aal: 'aal2' });
  });
  afterAll(async () => {
    await teardownInventoryTestDb(fix);
  });

  const po = async () =>
    (await fix.client.query(`SELECT status, row_version FROM app.purchase_order WHERE id = $1`, [fix.poId])).rows[0];
  const count = async (table: string) =>
    (await fix.client.query(`SELECT count(*)::int AS c FROM app.${table} WHERE company_id = $1`, [fix.env.seed.companyAId]))
      .rows[0].c;
  const line1 = (received: number, accepted: number, rejected: number) => ({
    purchase_order_line_id: fix.poLine1Id, item_id: fix.itemPlainId, location_id: fix.locMainId,
    received_quantity: received, accepted_quantity: accepted, rejected_quantity: rejected,
    ...(rejected > 0 ? { rejection_reason: 'PGR144 시험 불량' } : {}),
  });
  const line2 = (qty: number) => ({
    purchase_order_line_id: fix.poLine2Id, item_id: fix.itemLotId, location_id: fix.locMainId, lot_no: 'LOT-PGR144',
    received_quantity: qty, accepted_quantity: qty, rejected_quantity: 0,
  });
  const receive = (lines: unknown[]) =>
    callStockReceipt({
      token, companyId: fix.env.seed.companyAId,
      body: { purchase_order_id: fix.poId, movement_date: '2026-11-20', lines },
    });

  it('1. 불량만 있고 합격 0 이면 발주 상태는 ISSUED 그대로', async () => {
    const before = await po();
    const res = await receive([line1(5, 0, 5)]);
    expect(res.status).toBe(201);
    const after = await po();
    expect(after.status).toBe('ISSUED');
    expect(Number(after.row_version)).toBe(Number(before.row_version));
  });

  it('2. 줄1 일부 입고 → PARTIALLY_RECEIVED, row_version 1 증가', async () => {
    const before = await po();
    const res = await receive([line1(30, 30, 0)]);
    expect(res.status).toBe(201);
    const after = await po();
    expect(after.status).toBe('PARTIALLY_RECEIVED');
    expect(Number(after.row_version)).toBe(Number(before.row_version) + 1);
  });

  it('3. 부분 입고 상태에서도 계속 입고되고, 전 줄 전량이면 RECEIVED', async () => {
    const res = await receive([line1(70, 70, 0), line2(50)]);
    expect(res.status).toBe(201);
    expect((await po()).status).toBe('RECEIVED');
  });

  it('4. 입고 완료(RECEIVED) 발주에 입고하면 409 PURCHASE_ORDER_NOT_RECEIVABLE, 입고·수불 0건', async () => {
    const before = { gr: await count('goods_receipt'), mv: await count('stock_movement') };
    const res = await receive([line1(1, 1, 0)]);
    expect(res.status).toBe(409);
    expect((await res.json()).error?.code).toBe('PURCHASE_ORDER_NOT_RECEIVABLE');
    expect(await count('goods_receipt')).toBe(before.gr);
    expect(await count('stock_movement')).toBe(before.mv);
  });

  it('5. 초안(DRAFT) 발주에 입고하면 409 PURCHASE_ORDER_NOT_RECEIVABLE, 입고·수불 0건', async () => {
    await fix.client.query(`UPDATE app.purchase_order SET status = 'DRAFT' WHERE id = $1`, [fix.poId]);
    const before = { gr: await count('goods_receipt'), mv: await count('stock_movement') };
    const res = await receive([line1(1, 1, 0)]);
    expect(res.status).toBe(409);
    expect((await res.json()).error?.code).toBe('PURCHASE_ORDER_NOT_RECEIVABLE');
    expect(await count('goods_receipt')).toBe(before.gr);
    expect(await count('stock_movement')).toBe(before.mv);
  });
});
```
- 이 상태로 verify 의 둘째 vitest 를 돌려 시험 2·3·4·5 가 실패하는지 먼저 본다.

### §4 새 파일 `src/server/inventory/poReceiptStatus.ts`

```ts
import { PoolClient } from 'pg';

// 발주 헤더 입고 상태를 입고 합격 수량 합에서 매번 다시 계산한다(Odoo purchase_stock _compute_receipt_status 기준).
// 증분 계산을 하지 않아 중간에 빠진 입고가 있어도 상태가 어긋나지 않는다. 헤더는 호출 전에 FOR UPDATE 로 잠겨 있어야 한다.
// 합계 기준은 잔량 검사(receipt.ts validateReceiptLines)와 같다: 취소되지 않은 입고 줄의 accepted_quantity.
// ponytail: 올리는 방향만 계산한다 — 입고 취소 경로가 생기면 그때 되내리기(RECEIVED→PARTIALLY_RECEIVED)를 넣는다.
export async function syncPurchaseOrderReceiptStatus(
  client: PoolClient,
  companyId: string,
  memberId: string,
  poId: string
): Promise<void> {
  const rows = (
    await client.query<{ quantity: string; rec: string }>(
      `SELECT pol.quantity, COALESCE(SUM(grl.accepted_quantity), 0) AS rec
       FROM app.purchase_order_line pol
       LEFT JOIN app.goods_receipt_line grl
         ON grl.company_id = pol.company_id AND grl.purchase_order_line_id = pol.id AND grl.cancelled_at IS NULL
       WHERE pol.company_id = $1 AND pol.purchase_order_id = $2 AND pol.cancelled_at IS NULL
       GROUP BY pol.id, pol.quantity`,
      [companyId, poId]
    )
  ).rows;
  if (rows.length === 0) return;
  const full = rows.every((r) => Number(r.rec) >= Number(r.quantity));
  const any = rows.some((r) => Number(r.rec) > 0);
  const next = full ? 'RECEIVED' : any ? 'PARTIALLY_RECEIVED' : null;
  if (!next) return;
  await client.query(
    `UPDATE app.purchase_order
     SET status = $3, row_version = row_version + 1, updated_at = clock_timestamp(), updated_by = $4
     WHERE company_id = $1 AND id = $2 AND status <> $3`,
    [companyId, poId, next, memberId]
  );
}
```

### §5 `src/server/inventory/receipt.ts`

- :7 `import type { StockReceiptInput, ...` 줄 바로 뒤에 `import { syncPurchaseOrderReceiptStatus } from './poReceiptStatus';`
- executeStockReceipt 안, `if (po.status === 'CANCELLED') throw new HttpError(409, 'PURCHASE_ORDER_CANCELLED', ...);`(:101) 줄 바로 뒤에:
```ts
    if (po.status !== 'ISSUED' && po.status !== 'PARTIALLY_RECEIVED') {
      throw new HttpError(409, 'PURCHASE_ORDER_NOT_RECEIVABLE', '발행된 발주서에만 입고할 수 있습니다(초안·입고 완료 발주는 불가)');
    }
```
- executeStockReceipt 끝의 `return { receipt_id: receiptId, document_no: receiptDocNo, status: 'ACCEPTED', lines: resultLines };`(:155) 바로 앞에:
```ts
  if (input.purchase_order_id) {
    await syncPurchaseOrderReceiptStatus(client, companyId, memberId, input.purchase_order_id);
  }
```
- 그 밖의 줄(:81-93 단일 입고 분기, validateReceiptLines, resolveLot)은 바꾸지 않는다.

### §6 커밋·보고서

git commit -m "PGR144-ABCPO: ABC 등급 직전 누적 기준(BC 방식)·발주 입고 상태 자동 갱신(Odoo 방식)"

- `git add` 는 owns 의 코드·시험 파일 5개만. REPORT.md 에 verify 출력 마지막 30줄. REPORT.md 는 커밋하지 않는다.

## 허용

- §1~§6 의 변경과 커밋 1개, REPORT.md 작성.

## 금지

- src/app/api/analytics/abc/route.ts 와 그 시험(route.test.ts·route.branch.test.ts)을 바꾸지 마라(엔진을 쓰지 않는 옛 경로).
- src/server/analytics/parity.test.ts:66-76 과 tests/pg/pgr122_cancelled_po_receipt.test.ts 의 단언을 바꾸거나 지우지 마라. skip·todo·시간 제한 변경 금지.
- src/server/purchasing/order.ts(closeOrder·cancelOrder)와 db/migrations 를 바꾸지 마라. 새 마이그레이션을 만들지 마라.
- abcEngine.ts 의 cumulative_sales_ratio 계산(자기 포함 반올림)과 반환 필드를 바꾸지 마라.
- `--no-verify` 금지, 백그라운드 실행 금지.
