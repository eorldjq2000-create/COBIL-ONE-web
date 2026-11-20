---
intent: "PGR143-RETURNSHIP: PG 판매 반품이 출하된 수량까지만 되게 한다. src/server/sales/returns.ts:58-65 는 기출하량을 app.sales_fulfillment_link 에서 읽는데 그 표에 쓰는 코드가 저장소 어디에도 없어 항상 0이고, :77 의 폴백(0이면 주문 수량)이 걸려 출하하지 않은 수량도 주문 수량까지 반품된다(ERP 참조 분석 modules/README.md 06 반품 결함). 기출하량을 실제 출하 표(app.shipment_line ⨝ app.shipment)에서 읽고 폴백을 없앤다"
risk: medium
base: 9ef9720d
bundle: "반품 수량 검증 1건 전용 — PG 시험 3개 파일을 함께 바꿔야 해 ECO·위임 계약과 묶지 않는다"
owns:
  - src/server/sales/returns.ts
  - tests/pg/fixtures/w4_s_db.ts
  - tests/pg/w4_s_returns.test.ts
  - tests/pg/w4_s_http.test.ts
  - REPORT.md
owns_source: "클로드·서브에이전트 확인(9ef9720d, 11-20). createSalesReturnTx 호출부는 src/app/api/v2/sales/returns/route.ts:12 하나. 시험은 callCreateReturn(tests/pg/fixtures/w4_s_api.ts:76)을 거치는 tests/pg/w4_s_returns.test.ts 와 tests/pg/w4_s_http.test.ts(it '반품 생성 및 상태 전이' :109) 둘이고 둘 다 출하 없이 반품을 만든다. 출하 수량 합산 기준 SQL 은 src/server/logistics/w4/shipment.ts:176-183(shipment_line·shipment 둘 다 cancelled_at IS NULL, status='SHIPPED'). shipment.status 값은 db/migrations/0001_init.sql:875 CHECK(PLANNED·INSTRUCTED·PICKED·SHIPPED·DELIVERED·CANCELLED). 시험에서 shipment 를 SQL 로 직접 넣는 선례는 tests/pg/pgr118_cancelled_rows_hidden.test.ts:80, tests/pg/w4_u_summary_delivery.test.ts:62. 화면(src/hooks/sales/useSalesReturns.ts:84, 출하 화면 안 SalesReturnModal)은 출하 후 반품만 쓴다"
tests_checked:
  - "EXCESSIVE_RETURN_QUANTITY 코드와 :81 문구를 단언하는 시험은 없다(grep). tests/pg/pgr118_cancelled_rows_hidden.test.ts 는 sales_return 을 SQL 로 직접 넣어 returns.ts 를 거치지 않는다"
verify: npx vitest run -c vitest.pg.config.mts tests/pg/w4_s_returns.test.ts tests/pg/w4_s_http.test.ts && npx tsc --noEmit -p tsconfig.json && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
prior_failure:
  - none
open:
  - none
---

# PGR143-RETURNSHIP — 반품은 출하된 수량까지만

## 할 일

### §1 시험용 출하 헬퍼 — `tests/pg/fixtures/w4_s_db.ts` 맨 끝(`cleanupSalesTestDb` 함수가 끝나는 `}` 뒤)에 추가

```ts

// PGR143: 반품 시험용 — 수주 라인 quantity 만큼 SHIPPED 출하를 남긴다(출하 흐름 자체는 tests/pg/w4_l_* 가 시험한다).
export async function seedShippedLine(env: SalesTestEnv, orderId: string, lineId: string, quantity: number): Promise<string> {
  const shipmentId = crypto.randomUUID();
  await withSalesAdmin(env, async (c) => {
    await c.query(
      `INSERT INTO app.shipment (id, company_id, branch_id, document_no, sales_order_id, status, shipped_at)
       VALUES ($1, $2, $3, $4, $5, 'SHIPPED', clock_timestamp())`,
      [shipmentId, env.seed.companyAId, env.seed.branchAId, `SHP-T-${shipmentId.slice(0, 8)}`, orderId]
    );
    await c.query(
      `INSERT INTO app.shipment_line (id, company_id, branch_id, shipment_id, sales_order_line_id, item_id, quantity)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.branchAId, shipmentId, lineId, env.seed.itemId, quantity]
    );
  });
  return shipmentId;
}
```
crypto·withSalesAdmin·SalesTestEnv 는 이 파일에 이미 있다(:1, :5, :11).

### §2 실패하는 시험 먼저 — `tests/pg/w4_s_returns.test.ts`

- :3 import 를 `import { initSalesTestDb, cleanupSalesTestDb, withSalesAdmin, seedShippedLine, type SalesTestEnv } from './fixtures/w4_s_db';` 로.
- beforeAll 안 `await callConfirmSalesOrder(orderId, {` … `});`(:32-37) 블록 바로 뒤에 한 줄: `    await seedShippedLine(env, orderId, lineId, 10);`
- it('반품 단계별 상태 전이 ...') 안 `await callConfirmSalesOrder(nOrderId, { ...optA(), body: {} });`(:124) 바로 뒤에 한 줄: `    await seedShippedLine(env, nOrderId, nLineId, 5);`
- 파일 마지막 describe 의 닫는 `});` 바로 앞(마지막 it 뒤)에 새 it 3개:

```ts
  const newConfirmedOrder = async (quantity: number) => {
    const res = await callCreateSalesOrder({
      ...optA(),
      body: { party_id: env.seed.partyId, lines: [{ item_id: env.seed.itemId, quantity, unit_price: 10000 }] },
    });
    const id = res.body.order.id as string;
    await callConfirmSalesOrder(id, { ...optA(), body: {} });
    return { id, lineId: res.body.order.lines[0].id as string };
  };
  const returnQty = (order: { id: string; lineId: string }, quantity: number) =>
    callCreateReturn({
      ...optA(),
      body: { sales_order_id: order.id, lines: [{ sales_order_line_id: order.lineId, quantity, reason: 'PGR143 시험' }] },
    });

  it('PGR143 출하 전 수주는 1개도 반품할 수 없다 (400 EXCESSIVE_RETURN_QUANTITY)', async () => {
    const order = await newConfirmedOrder(5);
    const res = await returnQty(order, 1);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('EXCESSIVE_RETURN_QUANTITY');
  });

  it('PGR143 부분 출하분까지만 반품된다 (10개 중 3개 출하 → 3개 201, 1개 더 400)', async () => {
    const order = await newConfirmedOrder(10);
    await seedShippedLine(env, order.id, order.lineId, 3);
    expect((await returnQty(order, 3)).status).toBe(201);
    const over = await returnQty(order, 1);
    expect(over.status).toBe(400);
    expect(over.body.error.code).toBe('EXCESSIVE_RETURN_QUANTITY');
  });

  it('PGR143 취소된 출하는 기출하량에서 빠진다', async () => {
    const order = await newConfirmedOrder(4);
    const shipmentId = await seedShippedLine(env, order.id, order.lineId, 4);
    await withSalesAdmin(env, (c) => c.query(
      `UPDATE app.shipment SET cancelled_at = clock_timestamp(), cancelled_by = $2, cancel_reason = '시험 취소' WHERE id = $1`,
      [shipmentId, crypto.randomUUID()]
    ));
    const res = await returnQty(order, 1);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('EXCESSIVE_RETURN_QUANTITY');
  });
```
- 이 파일 :1 에 `import crypto from 'node:crypto';` 가 이미 있다.
- 이 상태로 verify 의 첫 vitest 를 돌려 새 it 1·2·3 이 실패(지금은 폴백 때문에 201)하는지 먼저 본다.

### §3 `tests/pg/w4_s_http.test.ts` 기존 시험 준비 한 줄

- :6 import 를 `import { initSalesTestDb, cleanupSalesTestDb, createTestFileObject, withSalesAdmin, seedShippedLine, type SalesTestEnv } from './fixtures/w4_s_db';` 로.
- it('반품 생성 및 상태 전이 (REQUESTED -> APPROVED -> RECEIVED, 201/200)') 안 `await callConfirmSalesOrder(orderId, { ...optA(), body: {} });`(:120) 바로 뒤에 한 줄: `    await seedShippedLine(env, orderId, lineId, 10);`
- 이 파일의 다른 줄은 바꾸지 않는다.

### §4 `src/server/sales/returns.ts` 기출하량을 출하 표에서

- :58-65 의 기출하량 조회를 아래로 바꾼다(변수 이름 fulfillRes·fulfilledQty 는 그대로 둔다):

```ts
    // 기출하량: 취소되지 않은 SHIPPED·DELIVERED 출하의 라인 수량 합(src/server/logistics/w4/shipment.ts:176 과 같은 기준)
    const fulfillRes = await client.query(
      `SELECT COALESCE(SUM(sl.quantity), 0)::numeric AS fulfilled
       FROM app.shipment_line sl
       JOIN app.shipment s ON s.company_id = sl.company_id AND s.id = sl.shipment_id
       WHERE sl.sales_order_line_id = $1 AND sl.company_id = $2
         AND sl.cancelled_at IS NULL AND s.cancelled_at IS NULL
         AND s.status IN ('SHIPPED', 'DELIVERED')`,
      [line.sales_order_line_id, companyId]
    );
    const fulfilledQty = Number(fulfillRes.rows[0]?.fulfilled || 0);
```
- :77 `const maxAllowed = fulfilledQty > 0 ? fulfilledQty : orderLineQty;` → `const maxAllowed = fulfilledQty;`
- :55 `const orderLine = lineRes.rows[0];` 와 :56 `const orderLineQty = Number(orderLine.quantity);` 두 줄을 지운다(클로드 grep: 두 변수는 :56·:77 에서만 쓰인다, 남기면 미사용 변수 lint 오류).
- :81 문구 `'반품 수량이 출하 또는 수주 잔여 수량을 초과했습니다'` → `'반품 수량이 출하된 수량에서 이미 반품한 수량을 뺀 값을 넘습니다'`. 코드 'EXCESSIVE_RETURN_QUANTITY' 는 그대로.
- :26 허용 상태 목록과 그 밖의 줄은 바꾸지 않는다.

### §5 커밋·보고서

git commit -m "PGR143-RETURNSHIP: 반품은 출하된 수량까지만(출하 표 기준, 주문 수량 폴백 제거)"

- `git add` 는 owns 의 코드·시험 파일 4개만. REPORT.md 에 verify 출력 마지막 30줄. REPORT.md 는 커밋하지 않는다.

## 허용

- §1~§5 의 변경, 커밋 1개, REPORT.md 작성.

## 금지

- app.sales_fulfillment_link 표·마이그레이션·리소스 정의(src/server/resources/domains/sales_purchase_sales_orders.ts:92)를 바꾸거나 지우지 마라.
- src/server/logistics/w4/shipment.ts:176 을 바꾸지 마라.
- 기존 it 이름·단언(w4_s_returns.test.ts :58·:78·:90·:100·:110·:137 이하, w4_s_http.test.ts 반품 it 의 단언)을 바꾸거나 지우지 마라. skip·todo·시간 제한 변경 금지. 기존 시험의 반품 수량을 줄이지 마라.
- 새 마이그레이션을 만들지 마라.
- `--no-verify` 금지, 백그라운드 실행 금지.
