---
intent: "PGR122-POFIX: ① 발주 잔량 마감이 항상 실패한다 — src/hooks/usePurchaseOrders.parts.ts:48 이 close 요청 본문에 row_version 을 빼고 보내는데 src/app/api/v2/purchasing/orders/[id]/close/route.ts:5~10 OrderCloseSchema 는 row_version 필수(strict)라 400 이다. ② 취소된 발주에 입고가 들어간다 — src/server/purchasing/order.ts:110~115 cancelOrder 는 status 만 CANCELLED 로 바꾸고 cancelled_at 은 비워 두는데 src/server/inventory/receipt.ts:99 는 cancelled_at 만 검사한다. 마감 요청에 발주의 row_version 을 싣고, 입고는 상태가 CANCELLED 인 발주를 409 로 막는다"
risk: medium
base: c7096abf
owns:
  - src/hooks/usePurchaseOrders.parts.ts
  - src/hooks/usePurchaseOrders.ts
  - src/components/SCM/table/PurchaseOrderDetailModal.tsx
  - src/server/inventory/receipt.ts
  - src/hooks/usePurchaseOrders.close.test.ts
  - tests/pg/pgr122_cancelled_po_receipt.test.ts
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all c7096abf) + sonnet 조사. requestClosePO(usePurchaseOrders.parts.ts:34~74)의 호출부는 usePurchaseOrders.ts:133 closePO 하나, closePO 의 호출부는 PurchaseOrderDetailModal.tsx:29 하나다(src·tests grep). 이 세 이름을 import 하는 시험은 없다. 발주 목록(usePurchaseOrders.ts:59)의 row_version 은 범용 목록 SQL(src/server/resources/sql.ts:28~30 이 id·status·row_version 을 항상 고름)이 준 발주 행의 값이다. executeStockReceipt(receipt.ts:72)의 호출부는 src/app/api/v2/stock-receipts/route.ts:13 하나다. 입고 시험 틀은 tests/pg/w4_i_http.test.ts:21~46(픽스처 tests/pg/fixtures/w4_i_db.ts:106~124 가 ISSUED 발주와 2행을 만든다)을 따른다. 전용 취소 경로가 cancelled_at 을 찍게 하는 안은 PGR118 의 목록 숨김(cancelled_at IS NULL)과 겹쳐 취소한 발주가 목록에서 사라지므로 쓰지 않는다. 멱등 키: closePO 의 서명(sig)에 rowVersion 이 들어가 버전이 바뀌면 새 키를 쓴다"
tests_checked:
  - "tests/pg/w4_i_http.test.ts·w4_i_atomicity.test.ts·w4_i_inventory.test.ts·w4_i_scope.test.ts 는 ISSUED 발주로 입고하므로 수정 없이 통과해야 한다"
  - "src/hooks/useOrdersBranchScope.test.ts 는 usePurchaseOrders 의 목록 URL 만 보므로 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run src/hooks/usePurchaseOrders.close.test.ts src/hooks/useOrdersBranchScope.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pgr122_cancelled_po_receipt.test.ts tests/pg/w4_i_http.test.ts tests/pg/w4_i_atomicity.test.ts tests/pg/w4_i_inventory.test.ts tests/pg/w4_i_scope.test.ts tests/pg/w4_p_http.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs
attempt: 1
open:
  - none
---

# PGR122-POFIX — 발주 잔량 마감에 row_version 싣기, 취소된 발주 입고 막기

이 계약의 커밋 명령: `git commit -m "PGR122-POFIX: 발주 잔량 마감 요청에 row_version 을 싣고, 상태가 CANCELLED 인 발주의 입고를 409 로 막음"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
아래 두 새 파일을 내용 그대로 만든다(한 글자도 바꾸지 마라). 만든 뒤 `npx vitest run src/hooks/usePurchaseOrders.close.test.ts` 와 `npx vitest run -c vitest.pg.config.mts tests/pg/pgr122_cancelled_po_receipt.test.ts` 를 포그라운드로 돌려 실패하는 시험 이름과 실패한 단언(expected/received)을 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 3개 모두 실패한다.

**src/hooks/usePurchaseOrders.close.test.ts**
```ts
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock('@/lib/v2/client', () => ({ v2Fetch: vi.fn() }));

import { v2Fetch } from '@/lib/v2/client';
import { requestClosePO } from './usePurchaseOrders.parts';

// PGR122: 잔량 마감 요청이 row_version 을 빼먹어 서버 OrderCloseSchema(strict, row_version 필수)에 항상 400 으로 막혔다.
describe('PGR122 발주 잔량 마감 요청 본문', () => {
  beforeEach(() => {
    vi.mocked(v2Fetch).mockReset();
  });

  it('close 요청 본문에 발주의 row_version 과 사유를 담는다', async () => {
    vi.mocked(v2Fetch).mockResolvedValue({ ok: true } as any);
    const ok = await requestClosePO(vi.fn(), 'po-1', '잔량 없음', 7, 'idem-1');
    expect(ok).toBe(true);
    expect(v2Fetch).toHaveBeenCalledTimes(1);
    const [url, init] = vi.mocked(v2Fetch).mock.calls[0] as unknown as [string, { body: string; headers: unknown }];
    expect(url).toBe('/api/v2/purchasing/orders/po-1/close');
    expect(JSON.parse(init.body)).toEqual({ row_version: 7, reason: '잔량 없음' });
    expect(init.headers).toEqual({ 'Idempotency-Key': 'idem-1' });
  });

  it('close 가 없을 때의 cancel 대체 요청도 같은 row_version 을 쓴다', async () => {
    vi.mocked(v2Fetch)
      .mockRejectedValueOnce(Object.assign(new Error('없음'), { status: 404 }))
      .mockResolvedValueOnce({ ok: true } as any);
    const ok = await requestClosePO(vi.fn(), 'po-1', '잔량 없음', 7, 'idem-1');
    expect(ok).toBe(true);
    const [url, init] = vi.mocked(v2Fetch).mock.calls[1] as unknown as [string, { body: string }];
    expect(url).toBe('/api/v2/purchasing/orders/po-1/cancel');
    expect(JSON.parse(init.body)).toEqual({ row_version: 7, reason: '잔량 없음' });
  });
});
```

**tests/pg/pgr122_cancelled_po_receipt.test.ts**
```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupInventoryTestDb, teardownInventoryTestDb, InventoryTestFixture } from './fixtures/w4_i_db';
import { createTestToken, callStockReceipt } from './fixtures/w4_i_api';

// PGR122: 전용 발주 취소(src/server/purchasing/order.ts cancelOrder)는 status 만 CANCELLED 로 바꾸고 cancelled_at 은 비워 둔다.
// 입고(src/server/inventory/receipt.ts executeStockReceipt)는 cancelled_at 만 봐서 취소된 발주에도 입고가 들어갔다.
describe('PGR122 취소된 발주 입고 금지', () => {
  let fix: InventoryTestFixture;
  let token: string;

  beforeAll(async () => {
    fix = await setupInventoryTestDb('pgr122_po_receipt');
    token = await createTestToken(fix.env.seed.userAId, { aal: 'aal2' });
  });

  afterAll(async () => {
    await teardownInventoryTestDb(fix);
  });

  const count = async (table: string) =>
    (await fix.client.query(`SELECT count(*)::int AS c FROM app.${table} WHERE company_id = $1`, [fix.env.seed.companyAId]))
      .rows[0].c;

  it('상태가 CANCELLED 인 발주에는 입고할 수 없다(409, 입고·수불 0건)', async () => {
    await fix.client.query(`UPDATE app.purchase_order SET status = 'CANCELLED' WHERE id = $1`, [fix.poId]);
    const before = { gr: await count('goods_receipt'), mv: await count('stock_movement') };
    const res = await callStockReceipt({
      token,
      companyId: fix.env.seed.companyAId,
      body: {
        purchase_order_id: fix.poId,
        movement_date: '2026-11-09',
        lines: [
          {
            purchase_order_line_id: fix.poLine1Id,
            item_id: fix.itemPlainId,
            location_id: fix.locMainId,
            received_quantity: 10,
            accepted_quantity: 10,
            rejected_quantity: 0,
          },
        ],
      },
    });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error?.code).toBe('PURCHASE_ORDER_CANCELLED');
    expect(await count('goods_receipt')).toBe(before.gr);
    expect(await count('stock_movement')).toBe(before.mv);
  });
});
```

### §2 발주 잔량 마감 요청 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base c7096abf 기준이다.

**src/hooks/usePurchaseOrders.parts.ts** (requestClosePO :34~74 안의 세 곳)
1. :37 `  reason: string,` 줄 바로 다음에 새 줄 `  rowVersion: number,` 를 넣는다(:38 `  idempotencyKey?: string` 는 그대로 그 다음에 남는다).
2. :48 `        body: JSON.stringify({ reason }),` → `        body: JSON.stringify({ row_version: rowVersion, reason }),`
3. :58 `            body: JSON.stringify({ row_version: 1, reason }),` → `            body: JSON.stringify({ row_version: rowVersion, reason }),`
같은 파일의 다른 함수(fetchPOItems·requestMarkPOPaid 등)는 바꾸지 마라.

**src/hooks/usePurchaseOrders.ts** (closePO :127~137 안의 세 곳)
4. :127 `    closePO: (orderId: string, reason: string) => {` → `    closePO: (orderId: string, reason: string, rowVersion: number) => {`
5. :129 줄 끝의 `, reason])` 를 `, reason, rowVersion])` 로 바꾼다(그 줄의 앞부분은 그대로).
6. :133 `      return requestClosePO(apiFetch, orderId, reason, closeIdemRef.current.key).then((ok) => {` → `      return requestClosePO(apiFetch, orderId, reason, rowVersion, closeIdemRef.current.key).then((ok) => {`

**src/components/SCM/table/PurchaseOrderDetailModal.tsx**
7. :29 안의 `closePO(selectedPO.id, closeReason)` → `closePO(selectedPO.id, closeReason, Number(selectedPO.row_version ?? 1))` (그 줄의 나머지 글자는 그대로)

### §3 취소된 발주 입고 막기 — src/server/inventory/receipt.ts
8. :99 줄 안의 `SELECT id FROM app.purchase_order` → `SELECT id, status FROM app.purchase_order` (그 줄의 나머지 글자, 특히 `AND cancelled_at IS NULL FOR UPDATE` 는 그대로)
9. :100 `    if (!po) throw new HttpError(404, 'PURCHASE_ORDER_NOT_FOUND', '발주서를 찾을 수 없습니다');` 줄 바로 다음에 새 줄을 넣는다:
`    if (po.status === 'CANCELLED') throw new HttpError(409, 'PURCHASE_ORDER_CANCELLED', '취소된 발주서에는 입고할 수 없습니다');`

### §4 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. exit 0 이면:
`git add src/hooks/usePurchaseOrders.parts.ts src/hooks/usePurchaseOrders.ts src/components/SCM/table/PurchaseOrderDetailModal.tsx src/server/inventory/receipt.ts src/hooks/usePurchaseOrders.close.test.ts tests/pg/pgr122_cancelled_po_receipt.test.ts`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 두 새 시험 파일의 통과 수(2/2, 1/1 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 두 새 시험 파일, §2·§3 의 9곳 바꿈, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 파일 내용 바꾸기 금지 — §1 의 두 새 파일 밖에서 기대값·단언(toBe·toEqual)을 고치거나 지우거나 skip 하지 마라. 시험이 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- src/app/api/v2/purchasing/orders/[id]/close/route.ts:5~10 의 OrderCloseSchema 를 느슨하게(row_version optional·strict 제거) 바꾸지 마라. 이 라우트 파일 수정 금지.
- receipt.ts:100 의 404 PURCHASE_ORDER_NOT_FOUND 분기를 지우거나 바꾸지 마라. receipt.ts 의 다른 줄과 validateReceiptLines 수정 금지.
- src/server/purchasing/order.ts:110~115 cancelOrder 를 고치지 마라(cancelled_at 을 찍지 마라). 마이그레이션 파일 추가 금지.
- tests/pg/w4_i_http.test.ts:1 이하 기존 시험 수정 금지. --no-verify 금지. owns 밖 파일 수정 금지.
