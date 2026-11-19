---
intent: "PGR121-LATETRANS: 범용 전이(src/app/api/v2/r/[resource]/[id]/transition/route.ts:73~81 → src/server/resources/sql.ts buildTransition)는 전이 표에 있는 간선이면 상태만 바꾼다. 수주 PARTIALLY_FULFILLED→CANCELLED·발주 PARTIALLY_RECEIVED→CANCELLED·출하 SHIPPED→CANCELLED·외주 RECEIVED→CANCELLED·실사 COUNTING→APPROVED·APPROVED→POSTED 는 전용 경로의 검사(src/server/purchasing/order.ts:96~109 입고 뒤 취소 금지, 실사 2차 결재·재고 조정)를 건너뛴다. 이 6개 간선을 범용 전이 표에서 뺀다"
risk: high
base: 3e3845b8
owns:
  - src/server/resources/domains/sales_purchase_sales_orders.ts
  - src/server/resources/domains/sales_purchase_purchase_orders.ts
  - src/server/resources/domains/inventory_logistics_logistics.ts
  - src/server/resources/domains/inventory_logistics_subcontract.ts
  - src/server/resources/domains/inventory_logistics_stock.ts
  - tests/pg/pgr3_2_registry.test.ts
  - tests/pg/pgr3_3_registry.test.ts
  - tests/pg/pgr121_late_transitions.test.ts
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all 3e3845b8). 범용 전이 라우트를 부르는 화면 코드(src 전체 grep '/transition')에는 이 5개 자원이 없다 — 수주·발주·출하·외주·실사 화면은 전용 경로(src/app/api/v2/inventory/counts/[id]/submit·post 등)만 쓴다. 전이 표를 읽는 시험은 tests/pg/pgr3_*_registry.test.ts 뿐이고, 이 5개 표를 보는 것은 pgr3_2_registry(:164 sales_order·purchase_order, 예외 값은 정렬된 전체 간선)와 pgr3_3_registry(:121~126 shipment·subcontract_order·inventory_count, 예외 간선을 양쪽에서 빼고 비교) 둘이다. 범용 전이를 부르는 기존 시험 중 이 5개 자원은 pgr3_2_flow(수주 DRAFT→APPROVED, 발주 DRAFT→ISSUED), pgr3_3_flow_stock(DRAFT→COUNTING, 금지 DRAFT→POSTED), pgr3_3_flow_subcontract(DRAFT→ISSUED, 금지 DRAFT→SETTLED), w4_l_atomicity:109~115(출하는 readOnly 라 405) 뿐이고 모두 남는 간선이다. 새 시험의 수주·발주 전이 SQL 과 실사 COUNTING·APPROVED 행 삽입은 클로드가 11-20 남은 시험 DB 에서 롤백 트랜잭션으로 돌려 성공을 확인했다. 실사 권한은 pgr3_2 시드 밖이라 새 시험이 직접 준다(전이 라우트는 to 가 승인 상태면 approve, 아니면 update 권한을 본다, route.ts:61~63)"
tests_checked:
  - "tests/pg/pgr3_2_flow.test.ts·pgr3_3_flow_stock.test.ts·pgr3_3_flow_subcontract.test.ts·w4_l_atomicity.test.ts·pgr119_cancel_status_guard.test.ts 는 수정 없이 통과해야 한다(남는 간선만 쓴다)"
  - "tests/pg/pgr3_2_registry.test.ts:164 와 pgr3_3_registry.test.ts:121~126 은 §3 의 예외 상수가 들어가야 통과한다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr121_late_transitions.test.ts tests/pg/pgr3_2_registry.test.ts tests/pg/pgr3_3_registry.test.ts tests/pg/pgr119_cancel_status_guard.test.ts tests/pg/w4_l_atomicity.test.ts tests/pg/pgr3_2_flow.test.ts tests/pg/pgr3_3_flow_stock.test.ts tests/pg/pgr3_3_flow_subcontract.test.ts tests/pg/pgr3_3_flow_logistics.test.ts tests/pg/pgr3_0_sql.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs
attempt: 1
open:
  - none
---

# PGR121-LATETRANS — 늦은 상태의 범용 전이 간선 6개를 뺀다

이 계약의 커밋 명령: `git commit -m "PGR121-LATETRANS: 범용 전이 표에서 늦은 취소·실사 승인·게시 간선을 빼 전용 경로 검사를 건너뛰지 못하게 함"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 파일 `tests/pg/pgr121_late_transitions.test.ts` 를 아래 내용 그대로 만든다(한 글자도 바꾸지 마라). 만든 뒤 `npx vitest run -c vitest.pg.config.mts tests/pg/pgr121_late_transitions.test.ts` 를 포그라운드로 돌려 실패하는 시험 이름과 실패한 단언(expected/received)을 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 4개 모두 실패한다(전이 표가 아직 옛 값이고, 늦은 간선 전이가 400 대신 200 이다).

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import { initPg32, withAdmin, api, Pg32Env } from './fixtures/pgr3_2_seed';
import { getResource } from '../../src/server/resources';

// PGR121: 범용 전이(/api/v2/r/[resource]/[id]/transition)가 늦은 상태의 행을 상태만 CANCELLED·APPROVED·POSTED 로 바꿔
// 전용 경로의 검사(입고 뒤 발주 취소 금지·실사 2차 결재·실사 재고 조정)를 건너뛰었다. 그 간선을 범용 전이 표에서 뺀다.
const EXPECTED: Record<string, Record<string, string[]>> = {
  'sales-orders': { DRAFT: ['APPROVED'], APPROVED: ['PARTIALLY_FULFILLED'], PARTIALLY_FULFILLED: ['FULFILLED'] },
  'purchase-orders': { DRAFT: ['ISSUED'], ISSUED: ['PARTIALLY_RECEIVED'], PARTIALLY_RECEIVED: ['RECEIVED'] },
  shipments: { PLANNED: ['INSTRUCTED'], INSTRUCTED: ['PICKED'], PICKED: ['SHIPPED'], SHIPPED: ['DELIVERED'] },
  'subcontract-orders': {
    DRAFT: ['ISSUED'],
    ISSUED: ['MATERIAL_ISSUED'],
    MATERIAL_ISSUED: ['PARTIALLY_RECEIVED'],
    PARTIALLY_RECEIVED: ['RECEIVED'],
    RECEIVED: ['SETTLED'],
  },
  'inventory-counts': { DRAFT: ['COUNTING'] },
};

describe('PGR121 늦은 상태 범용 전이 표', () => {
  it('5개 자원의 범용 전이 표가 정해진 값이다', () => {
    for (const [name, t] of Object.entries(EXPECTED)) expect(getResource(name)?.transitions, name).toEqual(t);
  });
});

describe('PGR121 늦은 상태 범용 전이 금지(DB)', () => {
  let env: Pg32Env;
  let A: { token: string; companyId: string };
  const row = (table: string, id: string) =>
    withAdmin(env, async (c) => (await c.query(`SELECT status, cancelled_at FROM app.${table} WHERE id = $1`, [id])).rows[0]);
  const move = (resource: string, id: string, from: string, to: string) =>
    api('POST', resource, { ...A, id, sub: 'transition', body: { from, to } });
  const ok = async (resource: string, id: string, from: string, to: string) => {
    const r = await move(resource, id, from, to);
    expect(r.status, `${resource} ${from}>${to} ${JSON.stringify(r.json)}`).toBe(200);
  };
  const refused = async (resource: string, table: string, id: string, from: string, to: string) => {
    const r = await move(resource, id, from, to);
    expect(r.status, `${resource} ${from}>${to} ${JSON.stringify(r.json)}`).toBe(400);
    expect(r.json.error?.code).toBe('TRANSITION_NOT_ALLOWED');
    const after = await row(table, id);
    expect(after.status).toBe(from);
    expect(after.cancelled_at).toBeNull();
  };

  beforeAll(async () => {
    env = await initPg32('pgr121_late');
    A = { token: env.tokenA, companyId: env.seed.companyAId };
    // 실사는 영업·구매 시드 권한 밖이라 이 시험에서만 회사 A 멤버에게 수정·승인 권한을 준다
    await withAdmin(env, async (c) => {
      for (const action of ['read', 'update', 'approve']) {
        await c.query(
          `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
           VALUES ($1, $2, $3, $4, 'inventory_count', 'COMPANY', clock_timestamp() - interval '1 hour')`,
          [crypto.randomUUID(), env.seed.companyAId, env.seed.memberAId, action]
        );
      }
    });
  }, 120_000);
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('일부 출고된 수주는 범용 전이로 CANCELLED 가 되지 않는다', async () => {
    const created = await api('POST', 'sales-orders', {
      ...A,
      body: {
        party_id: env.seed.partyId,
        order_date: '2026-03-15',
        delivery_due_date: '2026-03-30',
        shipping_address: { line1: '서울' },
        recipient_name: '홍길동',
      },
    });
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    const id = created.json.id;
    await ok('sales-orders', id, 'DRAFT', 'APPROVED');
    await ok('sales-orders', id, 'APPROVED', 'PARTIALLY_FULFILLED');
    await refused('sales-orders', 'sales_order', id, 'PARTIALLY_FULFILLED', 'CANCELLED');
  });

  it('일부 입고된 발주는 범용 전이로 CANCELLED 가 되지 않는다', async () => {
    const created = await api('POST', 'purchase-orders', {
      ...A,
      body: { supplier_id: env.seed.partyId, order_date: '2026-04-01', warehouse_id: env.seed.warehouseId },
    });
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    const id = created.json.id;
    await ok('purchase-orders', id, 'DRAFT', 'ISSUED');
    await ok('purchase-orders', id, 'ISSUED', 'PARTIALLY_RECEIVED');
    await refused('purchase-orders', 'purchase_order', id, 'PARTIALLY_RECEIVED', 'CANCELLED');
  });

  it('실사는 범용 전이로 승인·게시되지 않는다(전용 결재·게시 경로만)', async () => {
    const [counting, approved] = [crypto.randomUUID(), crypto.randomUUID()];
    await withAdmin(env, async (c) => {
      await c.query(
        `INSERT INTO app.inventory_count (id, company_id, document_no, warehouse_id, count_date, status) VALUES
         ($1, $3, 'CNT-121-A', $4, CURRENT_DATE, 'COUNTING'), ($2, $3, 'CNT-121-B', $4, CURRENT_DATE, 'APPROVED')`,
        [counting, approved, env.seed.companyAId, env.seed.warehouseId]
      );
    });
    await refused('inventory-counts', 'inventory_count', counting, 'COUNTING', 'APPROVED');
    await refused('inventory-counts', 'inventory_count', approved, 'APPROVED', 'POSTED');
  });
});
```

### §2 자원 전이 표 5개 파일 (바꿀 줄만, 나머지는 그대로)
줄 번호는 base 3e3845b8 기준이다. 파일은 모두 src/server/resources/domains/ 아래에 있다. 각 항목은 "파일:줄 의 찾을 줄 → 바꿀 줄" 이다.

1. sales_purchase_sales_orders.ts:52 `    PARTIALLY_FULFILLED: ['FULFILLED', 'CANCELLED'],` → `    PARTIALLY_FULFILLED: ['FULFILLED'],`
2. sales_purchase_purchase_orders.ts:52 `    PARTIALLY_RECEIVED: ['RECEIVED', 'CANCELLED'],` → `    PARTIALLY_RECEIVED: ['RECEIVED'],`
3. inventory_logistics_logistics.ts:106 `      SHIPPED: ['DELIVERED', 'CANCELLED'],` → `      SHIPPED: ['DELIVERED'],` (같은 파일 :147 `      RELEASED: ['CLOSED', 'CANCELLED'],` 는 바꾸지 마라)
4. inventory_logistics_subcontract.ts:64 `      RECEIVED: ['SETTLED', 'CANCELLED'],` → `      RECEIVED: ['SETTLED'],`
5. inventory_logistics_stock.ts:150 `      COUNTING: ['APPROVED'],` 와 :151 `      APPROVED: ['POSTED'],` 두 줄을 지운다. :148 `    transitions: {`·:149 `      DRAFT: ['COUNTING'],`·:152 `    },` 는 그대로 둔다.

### §3 등록 시험 두 파일의 예외 상수 (이 두 곳만)
**tests/pg/pgr3_2_registry.test.ts** — :19 주석과 :21 한 줄을 바꾼다(:20 `const EXCLUDED_TABLES: string[] = [];` 는 그대로).
- :19 `// REPORT 에 적은 제외 목록(없음), 지도와 간선이 다른 표의 예외(없음)` → `// REPORT 에 적은 제외 목록(없음). 지도와 간선이 다른 표의 예외: PGR121 이 늦은 취소 간선을 뺀 수주·발주(값은 정렬된 전체 간선)`
- :21 `const EDGE_EXCEPTIONS: Record<string, string[]> = {};` → 아래 네 줄:
```ts
const EDGE_EXCEPTIONS: Record<string, string[]> = {
  purchase_order: ['DRAFT>ISSUED', 'ISSUED>PARTIALLY_RECEIVED', 'PARTIALLY_RECEIVED>RECEIVED'],
  sales_order: ['APPROVED>PARTIALLY_FULFILLED', 'DRAFT>APPROVED', 'PARTIALLY_FULFILLED>FULFILLED'],
};
```

**tests/pg/pgr3_3_registry.test.ts** — :16 주석과 :17 한 줄을 바꾼다.
- :16 `// 지도 "- 상태:" 줄과 transitions 가 다른 자원의 예외(없음 — 모두 줄 그대로 등록).` → `// 지도 "- 상태:" 줄과 transitions 가 다른 자원의 예외: PGR121 이 범용 전이에서 뺀 간선(양쪽에서 빼고 비교).`
- :17 `const EDGE_EXCEPTIONS: Record<string, string[]> = {};` → 아래 다섯 줄:
```ts
const EDGE_EXCEPTIONS: Record<string, string[]> = {
  shipment: ['SHIPPED>CANCELLED'],
  subcontract_order: ['RECEIVED>CANCELLED'],
  inventory_count: ['COUNTING>APPROVED', 'APPROVED>POSTED'],
};
```
두 파일의 그 밖의 줄(특히 pgr3_2 :164 와 pgr3_3 :121~126 의 비교 단언)은 바꾸지 마라.

### §4 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. exit 0 이면:
`git add src/server/resources/domains/sales_purchase_sales_orders.ts src/server/resources/domains/sales_purchase_purchase_orders.ts src/server/resources/domains/inventory_logistics_logistics.ts src/server/resources/domains/inventory_logistics_subcontract.ts src/server/resources/domains/inventory_logistics_stock.ts tests/pg/pgr3_2_registry.test.ts tests/pg/pgr3_3_registry.test.ts tests/pg/pgr121_late_transitions.test.ts`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 새 시험 파일의 통과 수(4/4 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험 파일, §2 의 5개 파일 바꿈, §3 의 두 시험 파일 예외 상수, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 파일 내용 바꾸기 금지 — §1 새 시험과 §3 에 적힌 곳 밖에서 기대값·단언(toBe·toEqual·toContain)을 고치거나 지우거나 skip 하지 마라. 시험이 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- src/app/api/v2/r/[resource]/[id]/transition/route.ts:73~81 의 400 TRANSITION_NOT_ALLOWED 분기와 :86~101 의 404·409 분기 수정 금지. src/server/resources/sql.ts·types.ts 수정 금지.
- readOnly·cancellable·cancelStatuses·cancelSetsStatus·editableStatuses·initialStatus 줄을 바꾸지 마라. §2 에 없는 간선을 더하거나 빼지 마라.
- docs/design/pg-rebuild/01_domain_map.md:56 이하 지도 문서 수정 금지(예외는 §3 상수로만 둔다). src/server/purchasing/order.ts·src/server/logistics/w4/shipment.ts 수정 금지. 마이그레이션 파일 추가 금지.
- tests/pg/pgr3_2_flow.test.ts:1 이하 §3 에 없는 기존 시험 수정 금지. --no-verify 금지. owns 밖 파일 수정 금지.
