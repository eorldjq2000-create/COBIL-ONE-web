---
intent: "PGR119-CANCELGUARD: 범용 취소(src/app/api/v2/r/[resource]/[id]/cancel/route.ts → src/server/resources/sql.ts:126~132 buildCancel)는 상태를 보지 않아 승인된 수주·발행된 발주·출고된 출하도 cancelled_at 이 찍힌다. 전용 취소 경로(src/server/logistics/w4/shipment.ts·src/server/purchasing/order.ts cancelOrder)의 상태 검사를 그대로 우회한다. 자원 정의에 범용 취소 허용 상태(cancelStatuses)와 상태 바꿈(cancelSetsStatus)을 두고, 범용 전이와 렌탈 계약 동작이 취소된 행을 움직이지 않게 막는다"
risk: high
base: b792d485
owns:
  - src/server/resources/types.ts
  - src/server/resources/sql.ts
  - src/app/api/v2/r/[resource]/[id]/cancel/route.ts
  - src/server/resources/domains/sales_purchase_sales_orders.ts
  - src/server/resources/domains/sales_purchase_purchase_orders.ts
  - src/server/resources/domains/inventory_logistics_logistics.ts
  - src/server/resources/domains/inventory_logistics_stock.ts
  - src/server/resources/domains/inventory_logistics_subcontract.ts
  - src/server/resources/domains/groupware_service_rental.ts
  - src/server/resources/domains/quality_finance_quality.ts
  - src/server/resources/domains/quality_finance_accounts.ts
  - src/server/resources/domains/sales_purchase_trade.ts
  - src/server/resources/domains/subscription_ai_portal_ai.ts
  - src/server/groupware/w4/rental.ts
  - tests/pg/pgr119_cancel_status_guard.test.ts
  - tests/pg/pgr3_2_flow.test.ts
  - tests/pg/pgr118_cancelled_rows_hidden.test.ts
  - PLAN.md
  - REPORT.md
owns_source: "클로드 조사(rebuild/pgr35-all b792d485). buildCancel·buildTransition 호출부는 cancel/route.ts:65·transition/route.ts:83 두 곳과 tests/pg/pgr3_0_sql.test.ts 뿐이다. 범용 취소를 부르는 시험(tests/pg 전체 grep): 이 계약의 16개 자원 중 pgr3_2_flow(sales-orders APPROVED·purchase-orders ISSUED·import-shipments SHIPPED 취소, 앞의 둘은 이번에 409 로 바뀐다), pgr3_3_flow_stock(inventory-counts COUNTING), pgr3_3_flow_subcontract(subcontract-orders ISSUED), pgr3_5_flow(quality-inspections), pgr3_9_flow:225(ai-interactions)만 부르고 나머지는 허용 상태 안이다. 전이를 쓰는 자원 표 63개 모두 cancelled_at 열이 있다(남은 시험 DB information_schema 확인). 상태를 CANCELLED 로 바꾸는 7개 표(sales_order·sales_return·goods_receipt·inventory_count·subcontract_order·quality_inspection·import_shipment)는 상태 CHECK 에 CANCELLED 가 있다. 새 시험의 INSERT·취소·새 SQL·렌탈 개시 쿼리는 클로드가 11-20 남은 시험 DB 에서 롤백 트랜잭션으로 돌려 기대값(전이 0행·허용 취소 CANCELLED·빈 목록 0행·취소 계약/자산 읽기 0행·겹침 0행·개시 ACTIVE)을 확인했다. 화면은 범용 취소를 sales-orders 에서만 부르고 그 3곳은 도달하지 않는다(설계 검수)"
tests_checked:
  - "tests/pg/pgr3_0_sql.test.ts:109~116 buildCancel 단언은 partyDef(새 필드 없음)라 글자가 같아 그대로 통과해야 한다. :99~106 buildTransition 의 toContain('WHERE \"id\" = $3 AND \"status\" = $4') 도 그대로 통과한다"
  - "tests/pg/pgr3_9_flow.test.ts:225 ai-interactions 취소 200, pgr3_3_flow_stock·pgr3_3_flow_subcontract·pgr3_5_flow 의 취소 200 은 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr119_cancel_status_guard.test.ts tests/pg/pgr3_2_flow.test.ts tests/pg/pgr3_0_sql.test.ts tests/pg/pgr3_3_flow_stock.test.ts tests/pg/pgr3_3_flow_subcontract.test.ts tests/pg/pgr3_3_flow_logistics.test.ts tests/pg/pgr3_5_flow.test.ts tests/pg/pgr3_9_flow.test.ts tests/pg/pgr3_1_flows.test.ts tests/pg/pgr3_6_flow.test.ts tests/pg/pgr118_cancelled_rows_hidden.test.ts tests/pg/w4_g_rental.test.ts tests/pg/pgr3_0b_readonly.test.ts tests/pg/pgr3_0c_params.test.ts tests/pg/pgr3_1_registry.test.ts tests/pg/pgr3_2_registry.test.ts tests/pg/pgr3_4_registry.test.ts tests/pg/pgr3_6_registry.test.ts tests/pg/pgr3_7_registry.test.ts tests/pg/pgr3_8_registry.test.ts tests/pg/pgr3_z_fixes.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/test-collection-guard.mjs && node scripts/harness/lint-flat.mjs
attempt: 1
open:
  - none
---

# PGR119-CANCELGUARD — 범용 취소에 상태 허용목록, 취소된 행은 전이·렌탈 동작 금지

이 계약의 커밋 명령: `git commit -m "PGR119-CANCELGUARD: 범용 취소에 자원별 허용 상태·CANCELLED 상태 바꿈 추가, 범용 전이와 렌탈 계약 동작이 취소된 행을 건드리지 않게 함"`

## 할 일 (순서대로, 글자 그대로)

### §1 실패하는 시험 먼저
새 파일 `tests/pg/pgr119_cancel_status_guard.test.ts` 를 아래 내용 그대로 만든다(한 글자도 바꾸지 마라). 만든 뒤 `npx vitest run -c vitest.pg.config.mts tests/pg/pgr119_cancel_status_guard.test.ts` 를 포그라운드로 돌려 실패하는 시험 이름과 실패한 단언(expected/received)을 REPORT.md 의 "## 고치기 전" 절에 적는다. 기대: 12개 중 '허용목록이 없는 자원은 예전 취소 SQL 과 글자까지 같다' 와 '상태를 CANCELLED 로 바꾸는 7개 표는 상태 CHECK 에 CANCELLED 가 있다' 2개만 통과하고 나머지 10개는 실패한다(이 단계의 tsc 오류는 §2 에서 풀린다).

```ts
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import crypto from 'node:crypto';
import { z } from 'zod';
import type { PoolClient } from 'pg';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import { initPg32, withAdmin, api, Pg32Env } from './fixtures/pgr3_2_seed';
import { buildCancel, buildTransition } from '../../src/server/resources/sql';
import type { ResourceDef } from '../../src/server/resources/types';
import { getResource } from '../../src/server/resources';
import { actRentalContract } from '../../src/server/groupware/w4/rental';

// PGR119: 범용 취소(/api/v2/r/[resource]/[id]/cancel)는 상태를 보지 않아 승인된 수주·출고된 출하도 취소됐다.
// 자원마다 범용 취소를 허용할 상태(cancelStatuses)를 두고, 상태 CHECK 에 CANCELLED 가 있는 표는 상태도 바꾼다.
const OLD_CANCEL =
  'UPDATE app."party" SET "cancelled_at" = clock_timestamp(), "cancelled_by" = $1, "cancel_reason" = $2, "row_version" = "row_version" + 1, "updated_at" = clock_timestamp(), "updated_by" = $1 WHERE "id" = $3 AND "cancelled_at" IS NULL RETURNING *';

const baseDef: ResourceDef = {
  name: 'parties',
  table: 'party',
  resourceType: 'party',
  createSchema: z.object({ party_code: z.string() }),
  listColumns: ['party_code'],
  cancellable: true,
};

// set: 범용 취소 때 상태 열도 'CANCELLED' 로 바꾸는지(true) 그대로 두는지(undefined)
const EXPECTED: Record<string, { statuses: string[]; set: true | undefined }> = {
  'sales-orders': { statuses: ['DRAFT'], set: true },
  'sales-returns': { statuses: ['REQUESTED', 'APPROVED'], set: true },
  'goods-receipts': { statuses: ['PENDING_QC', 'REJECTED'], set: true },
  'inventory-counts': { statuses: ['DRAFT', 'COUNTING', 'APPROVED'], set: true },
  'subcontract-orders': { statuses: ['DRAFT', 'ISSUED'], set: true },
  'quality-inspections': { statuses: ['PLANNED', 'IN_PROGRESS'], set: true },
  'import-shipments': { statuses: ['PLANNED', 'SHIPPED'], set: true },
  'rental-contracts': { statuses: ['DRAFT'], set: undefined },
  'rental-assets': { statuses: ['AVAILABLE'], set: undefined },
  'rental-billing-schedules': { statuses: ['SCHEDULED'], set: undefined },
  'ai-interactions': { statuses: ['RECEIVED', 'REDACTED', 'SENT', 'FAILED'], set: undefined },
  'purchase-orders': { statuses: [], set: undefined },
  shipments: { statuses: [], set: undefined },
  'shipment-lines': { statuses: [], set: undefined },
  'inventory-lots': { statuses: [], set: undefined },
  'fiscal-years': { statuses: [], set: undefined },
};

describe('PGR119 범용 취소 SQL 과 자원 설정', () => {
  it('허용목록이 없는 자원은 예전 취소 SQL 과 글자까지 같다', () => {
    expect(buildCancel(baseDef).text).toBe(OLD_CANCEL);
  });

  it('허용목록과 상태 바꿈이 있으면 그 상태의 행만 고치고 상태를 CANCELLED 로 바꾼다', () => {
    const { text } = buildCancel({ ...baseDef, cancelStatuses: ['DRAFT'], cancelSetsStatus: true });
    expect(text).toContain(
      `"updated_by" = $1, "status" = 'CANCELLED' WHERE "id" = $3 AND "cancelled_at" IS NULL AND "status" = ANY($4::text[]) RETURNING *`
    );
  });

  it('허용목록만 있으면 상태 열은 그대로 둔다', () => {
    const { text } = buildCancel({ ...baseDef, cancelStatuses: ['AVAILABLE'] });
    expect(text).toContain('WHERE "id" = $3 AND "cancelled_at" IS NULL AND "status" = ANY($4::text[]) RETURNING *');
    expect(text).not.toContain("'CANCELLED'");
  });

  it('허용목록이 비면 범용 취소는 어떤 행도 고치지 않는다', () => {
    const { text } = buildCancel({ ...baseDef, cancelStatuses: [] });
    expect(text).toContain('WHERE "id" = $3 AND "cancelled_at" IS NULL AND false RETURNING *');
    expect(text).not.toContain('$4');
  });

  it('범용 전이 SQL 은 취소된 행을 고치지 않는다', () => {
    expect(buildTransition(baseDef).text).toContain(
      'WHERE "id" = $3 AND "status" = $4 AND "cancelled_at" IS NULL RETURNING *'
    );
  });

  it('16개 자원의 허용목록과 상태 바꿈 값이 정해진 값이다', () => {
    for (const [name, e] of Object.entries(EXPECTED)) {
      const def = getResource(name);
      expect(def?.cancellable, name).toBe(true);
      expect(def?.cancelStatuses, name).toEqual(e.statuses);
      expect(def?.cancelSetsStatus, name).toBe(e.set);
    }
  });
});

describe('PGR119 범용 취소 상태 제한(DB)', () => {
  let env: Pg32Env;
  let A: { token: string; companyId: string };
  const soBody = () => ({
    party_id: env.seed.partyId,
    order_date: '2026-03-15',
    delivery_due_date: '2026-03-30',
    shipping_address: { line1: '서울' },
    recipient_name: '홍길동',
  });
  const row = (table: string, id: string) =>
    withAdmin(env, async (c) => (await c.query(`SELECT status, cancelled_at FROM app.${table} WHERE id = $1`, [id])).rows[0]);
  const cancel = (resource: string, id: string) =>
    api('POST', resource, { ...A, id, sub: 'cancel', body: { reason: 'PGR119 시험 취소' } });
  const move = (resource: string, id: string, from: string, to: string) =>
    api('POST', resource, { ...A, id, sub: 'transition', body: { from, to } });

  beforeAll(async () => {
    env = await initPg32('pgr119_cancel');
    A = { token: env.tokenA, companyId: env.seed.companyAId };
  }, 120_000);
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('수주 초안은 범용 취소로 CANCELLED 가 되고, 그 뒤 전이와 재취소는 409', async () => {
    const created = await api('POST', 'sales-orders', { ...A, body: soBody() });
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    const id = created.json.id;
    const c1 = await cancel('sales-orders', id);
    expect(c1.status, JSON.stringify(c1.json)).toBe(200);
    expect(c1.json.status).toBe('CANCELLED');
    expect(c1.json.cancelled_at).toBeTruthy();
    const moved = await move('sales-orders', id, 'DRAFT', 'APPROVED');
    expect(moved.status).toBe(409);
    expect(moved.json.error?.code).toBe('INVALID_STATE');
    const c2 = await cancel('sales-orders', id);
    expect(c2.status).toBe(409);
    expect(c2.json.error?.code).toBe('ALREADY_CANCELLED');
  });

  it('승인된 수주의 범용 취소는 409 CONFLICT 이고 행은 그대로', async () => {
    const created = await api('POST', 'sales-orders', { ...A, body: soBody() });
    const id = created.json.id;
    expect((await move('sales-orders', id, 'DRAFT', 'APPROVED')).status).toBe(200);
    const c1 = await cancel('sales-orders', id);
    expect(c1.status).toBe(409);
    expect(c1.json.error?.code).toBe('CONFLICT');
    const r = await row('sales_order', id);
    expect(r.status).toBe('APPROVED');
    expect(r.cancelled_at).toBeNull();
  });

  it('발주는 범용 취소를 막는다(전용 취소 경로만) — 초안도 409 이고 행은 그대로', async () => {
    const created = await api('POST', 'purchase-orders', {
      ...A,
      body: { supplier_id: env.seed.partyId, order_date: '2026-04-01', warehouse_id: env.seed.warehouseId },
    });
    expect(created.status, JSON.stringify(created.json)).toBe(201);
    const id = created.json.id;
    const c1 = await cancel('purchase-orders', id);
    expect(c1.status).toBe(409);
    expect(c1.json.error?.code).toBe('CONFLICT');
    const r = await row('purchase_order', id);
    expect(r.status).toBe('DRAFT');
    expect(r.cancelled_at).toBeNull();
  });

  it('예전에 상태를 둔 채 취소된 수주는 범용 전이로 움직이지 않는다', async () => {
    const id = crypto.randomUUID();
    await withAdmin(env, async (c) => {
      await c.query(
        `INSERT INTO app.sales_order (id, company_id, document_no, party_id, order_date, status)
         VALUES ($1, $2, 'SO-119-OLD', $3, CURRENT_DATE, 'DRAFT')`,
        [id, env.seed.companyAId, env.seed.partyId]
      );
      await c.query(
        `UPDATE app.sales_order SET cancelled_at = clock_timestamp(), cancelled_by = $1, cancel_reason = 'PGR119 예전 취소' WHERE id = $2`,
        [env.seed.memberAId, id]
      );
    });
    const moved = await move('sales-orders', id, 'DRAFT', 'APPROVED');
    expect(moved.status).toBe(409);
    expect(moved.json.error?.code).toBe('INVALID_STATE');
    expect((await row('sales_order', id)).status).toBe('DRAFT');
  });

  it('렌탈: 취소한 계약·자산은 개시할 수 없고, 취소한 활성 계약은 겹침으로 세지 않는다', async () => {
    const C = env.seed.companyAId;
    const M = env.seed.memberAId;
    const [raLive, raGone, rcGone, rcOnGone, rcOld, rcNew] = Array.from({ length: 6 }, () => crypto.randomUUID());
    await withAdmin(env, async (c) => {
      await c.query(
        `INSERT INTO app.rental_asset (id, company_id, asset_no, item_id, status) VALUES
         ($1, $3, 'RA-119-LIVE', $4, 'AVAILABLE'), ($2, $3, 'RA-119-GONE', $4, 'AVAILABLE')`,
        [raLive, raGone, C, env.seed.itemId]
      );
      await c.query(
        `INSERT INTO app.rental_contract (id, company_id, contract_no, party_id, rental_asset_id, starts_on, billing_cycle, periodic_amount_krw, status) VALUES
         ($1, $5, 'RC-119-GONE', $6, $7, CURRENT_DATE, 'MONTHLY', 100, 'DRAFT'),
         ($2, $5, 'RC-119-ONGONE', $6, $8, CURRENT_DATE, 'MONTHLY', 100, 'DRAFT'),
         ($3, $5, 'RC-119-OLD', $6, $7, CURRENT_DATE, 'MONTHLY', 100, 'ACTIVE'),
         ($4, $5, 'RC-119-NEW', $6, $7, CURRENT_DATE, 'MONTHLY', 100, 'DRAFT')`,
        [rcGone, rcOnGone, rcOld, rcNew, C, env.seed.partyId, raLive, raGone]
      );
      const gone = `SET cancelled_at = clock_timestamp(), cancelled_by = $1, cancel_reason = 'PGR119 시험 취소' WHERE id = ANY($2::uuid[])`;
      await c.query(`UPDATE app.rental_contract ${gone}`, [M, [rcGone, rcOld]]);
      await c.query(`UPDATE app.rental_asset ${gone}`, [M, [raGone]]);
      const pc = c as unknown as PoolClient;
      await expect(actRentalContract(pc, C, M, rcGone, { action: 'ACTIVATE' })).rejects.toThrow('렌탈 계약을 찾을 수 없습니다');
      await expect(actRentalContract(pc, C, M, rcOnGone, { action: 'ACTIVATE' })).rejects.toThrow('렌탈 자산을 찾을 수 없습니다');
      const up = await actRentalContract(pc, C, M, rcNew, { action: 'ACTIVATE' });
      expect(up.status).toBe('ACTIVE');
    });
  });

  it('상태를 CANCELLED 로 바꾸는 7개 표는 상태 CHECK 에 CANCELLED 가 있다', async () => {
    const tables = Object.entries(EXPECTED)
      .filter(([, e]) => e.set)
      .map(([name]) => getResource(name)?.table as string);
    expect(tables.length).toBe(7);
    const r = await withAdmin(env, (c) =>
      c.query(
        `SELECT cl.relname, pg_get_constraintdef(co.oid) AS d FROM pg_constraint co
         JOIN pg_class cl ON cl.oid = co.conrelid JOIN pg_namespace n ON n.oid = cl.relnamespace
         WHERE n.nspname = 'app' AND co.contype = 'c' AND cl.relname = ANY($1)`,
        [tables]
      )
    );
    for (const t of tables) {
      const ok = r.rows.some((x: { relname: string; d: string }) => x.relname === t && x.d.includes('status') && x.d.includes("'CANCELLED'"));
      expect(ok, t).toBe(true);
    }
  });
});
```

### §2 공통 SQL·형식·라우트
줄 번호는 base b792d485 기준이다.

**src/server/resources/types.ts** — :22 `  cancellable?: boolean; // 취소 허용(cancelled_at/by/reason)` 줄 바로 다음에 두 줄을 넣는다:
```ts
  cancelStatuses?: readonly string[]; // 있으면 범용 취소를 이 상태에서만 허용([] 이면 전용 경로만, PGR119)
  cancelSetsStatus?: boolean; // 범용 취소 때 상태 열도 'CANCELLED' 로 바꿈(상태 CHECK 에 CANCELLED 가 있는 표만)
```

**src/server/resources/sql.ts** — :126~132 의 buildCancel 함수 전체를 아래로 바꾼다:
```ts
export function buildCancel(def: ResourceDef): { text: string } {
  const col = quoteIdent(def.statusColumn ?? 'status');
  const setStatus = def.cancelSetsStatus ? `, ${col} = 'CANCELLED'` : '';
  // 상태 허용목록: 없으면 제한 없음, [] 이면 범용 취소 막음(재조회가 404·409 를 가른다), 있으면 그 상태만(PGR119)
  const guard = !def.cancelStatuses ? '' : def.cancelStatuses.length ? ` AND ${col} = ANY($4::text[])` : ' AND false';
  return {
    text: `UPDATE app.${quoteIdent(
      def.table
    )} SET "cancelled_at" = clock_timestamp(), "cancelled_by" = $1, "cancel_reason" = $2, "row_version" = "row_version" + 1, "updated_at" = clock_timestamp(), "updated_by" = $1${setStatus} WHERE "id" = $3 AND "cancelled_at" IS NULL${guard} RETURNING *`,
  };
}
```
같은 파일 buildTransition(:113~124)은 :122 `    )} = $4 RETURNING *`,` 한 줄만 `    )} = $4 AND "cancelled_at" IS NULL RETURNING *`,` 로 바꾼다.

**src/app/api/v2/r/[resource]/[id]/cancel/route.ts** — :66 `      const values = [ctx.memberId, ctx.input.reason, id];` 를 아래 두 줄로 바꾼다(재조회·404·409 처리 :68~85 는 그대로):
```ts
      const values: unknown[] = [ctx.memberId, ctx.input.reason, id];
      if (def.cancelStatuses?.length) values.push([...def.cancelStatuses]);
```

### §3 자원 정의 16곳 (같은 파일에 두 곳이면 줄 번호가 큰 쪽부터 넣어라)
각 항목은 "파일:줄 의 `cancellable: true,` 줄 바로 다음에, 그 줄과 같은 들여쓰기로 넣을 줄" 이다. 다른 줄은 바꾸지 마라.

1. sales_purchase_sales_orders.ts:126 (sales-returns, 앞 줄 `    RECEIVED: ['REFUNDED', 'CLOSED'],` 다음의 `  },` 다음) → `  cancelStatuses: ['REQUESTED', 'APPROVED'],` 와 `  cancelSetsStatus: true,`
2. sales_purchase_sales_orders.ts:54 (sales-orders) → `  cancelStatuses: ['DRAFT'],` 와 `  cancelSetsStatus: true,`
3. sales_purchase_purchase_orders.ts:96 (goods-receipts) → `  cancelStatuses: ['PENDING_QC', 'REJECTED'],` 와 `  cancelSetsStatus: true,`
4. sales_purchase_purchase_orders.ts:54 (purchase-orders) → `  cancelStatuses: [], // 범용 취소 막음 — 발주 취소는 src/server/purchasing/order.ts cancelOrder 만`
5. inventory_logistics_logistics.ts:123 (shipment-lines) → `    cancelStatuses: [], // 범용 취소 막음 — 출하 취소는 src/server/logistics/w4/shipment.ts 만`
6. inventory_logistics_logistics.ts:109 (shipments) → `    cancelStatuses: [], // 범용 취소 막음 — 출하 취소는 src/server/logistics/w4/shipment.ts 만`
7. inventory_logistics_stock.ts:153 (inventory-counts) → `    cancelStatuses: ['DRAFT', 'COUNTING', 'APPROVED'],` 와 `    cancelSetsStatus: true,`
8. inventory_logistics_stock.ts:107 (inventory-lots) → `    cancelStatuses: [], // 범용 취소 막음 — 로트 취소는 재고 수량과 어긋난다`
9. inventory_logistics_subcontract.ts:67 (subcontract-orders) → `    cancelStatuses: ['DRAFT', 'ISSUED'],` 와 `    cancelSetsStatus: true,`
10. groupware_service_rental.ts:119 (rental-billing-schedules) → `    cancelStatuses: ['SCHEDULED'],`
11. groupware_service_rental.ts:92 (rental-contracts) → `    cancelStatuses: ['DRAFT'],`
12. groupware_service_rental.ts:59 (rental-assets) → `    cancelStatuses: ['AVAILABLE'],`
13. quality_finance_quality.ts:76 (quality-inspections) → `    cancelStatuses: ['PLANNED', 'IN_PROGRESS'],` 와 `    cancelSetsStatus: true,`
14. quality_finance_accounts.ts:50 (fiscal-years) → `    cancelStatuses: [], // 범용 취소 막음 — 회계연도는 마감으로만 닫는다`
15. sales_purchase_trade.ts:110 (import-shipments) → `  cancelStatuses: ['PLANNED', 'SHIPPED'],` 와 `  cancelSetsStatus: true,`
16. subscription_ai_portal_ai.ts:45 (ai-interactions) → `    cancelStatuses: ['RECEIVED', 'REDACTED', 'SENT', 'FAILED'],`

(파일은 모두 src/server/resources/domains/ 아래에 있다.)

### §4 렌탈 계약 동작 — src/server/groupware/w4/rental.ts 세 곳
1. :10 `     WHERE id = $1::uuid AND company_id = $2::uuid FOR UPDATE`,` → `     WHERE id = $1::uuid AND company_id = $2::uuid AND cancelled_at IS NULL FOR UPDATE`,`
2. :19 `         AND status IN ('ACTIVE', 'SUSPENDED') AND id != $3::uuid`,` → `         AND status IN ('ACTIVE', 'SUSPENDED') AND cancelled_at IS NULL AND id != $3::uuid`,`
3. :34 안의 `SELECT id FROM app.rental_asset WHERE id = $1::uuid AND company_id = $2::uuid FOR UPDATE` → `SELECT id FROM app.rental_asset WHERE id = $1::uuid AND company_id = $2::uuid AND cancelled_at IS NULL FOR UPDATE` (그 줄의 나머지 글자는 그대로)
:79·:86(getAssetsOverview, PGR118 이 고친 곳)과 그 밖의 줄은 바꾸지 마라.

### §5 기존 시험 두 파일 (동작이 바뀐 곳만)
**tests/pg/pgr3_2_flow.test.ts** — 승인된 수주와 발행된 발주는 이제 범용 취소가 409 다.
1. :33 `    filter: [string, string];` 줄 바로 다음에 두 줄을 넣는다:
```ts
    cancelStatus?: 200 | 409; // PGR119: 범용 취소가 막히는 상태면 409
    table?: string; // cancelStatus 409 일 때 행을 다시 읽을 표
```
2. :81~82 의 두 줄 `    expect(cancelled.status, JSON.stringify(cancelled.json)).toBe(200);` 와 `    expect(cancelled.json.cancelled_at).toBeDefined();` 바로 앞에 아래 블록을 넣는다(그 두 줄은 지우지도 바꾸지도 마라):
```ts
    if (opts.cancelStatus === 409) {
      // PGR119: 이 상태에서는 범용 취소를 막는다 — 409 이고 행은 그대로
      expect(cancelled.status, JSON.stringify(cancelled.json)).toBe(409);
      expect(cancelled.json.error?.code).toBe('CONFLICT');
      const [r] = await withAdmin(env, async (c) => (await c.query(`SELECT status, cancelled_at FROM app.${opts.table} WHERE id = $1`, [id])).rows);
      expect(r.status).toBe(opts.to);
      expect(r.cancelled_at).toBeNull();
      return;
    }
```
3. sales-orders 호출의 `      badTo: 'FULFILLED',` 줄 바로 다음에 `      cancelStatus: 409,` 와 `      table: 'sales_order',` 두 줄을 넣는다.
4. purchase-orders 호출의 `      badTo: 'RECEIVED',` 줄 바로 다음에 `      cancelStatus: 409,` 와 `      table: 'purchase_order',` 두 줄을 넣는다.
import-shipments 호출은 바꾸지 마라(SHIPPED 취소는 계속 200).

**tests/pg/pgr118_cancelled_rows_hidden.test.ts** — :15 주석 한 줄만 바꾼다:
`// PGR118: 범용 취소(/api/v2/r/[resource]/[id]/cancel)는 status 를 그대로 두고 cancelled_at 만 찍는다.` → `// PGR118: 범용 취소(/api/v2/r/[resource]/[id]/cancel)는 자원에 따라 status 를 그대로 두고 cancelled_at 만 찍는다(PGR119 부터 일부 자원은 CANCELLED 로 바꾼다).`

### §6 verify 를 포그라운드로 돌려 exit 0 확인 후 커밋
verify 를 백그라운드로 띄우지 마라. exit 0 이면:
`git add src/server/resources/types.ts src/server/resources/sql.ts "src/app/api/v2/r/[resource]/[id]/cancel/route.ts" src/server/resources/domains/sales_purchase_sales_orders.ts src/server/resources/domains/sales_purchase_purchase_orders.ts src/server/resources/domains/inventory_logistics_logistics.ts src/server/resources/domains/inventory_logistics_stock.ts src/server/resources/domains/inventory_logistics_subcontract.ts src/server/resources/domains/groupware_service_rental.ts src/server/resources/domains/quality_finance_quality.ts src/server/resources/domains/quality_finance_accounts.ts src/server/resources/domains/sales_purchase_trade.ts src/server/resources/domains/subscription_ai_portal_ai.ts src/server/groupware/w4/rental.ts tests/pg/pgr119_cancel_status_guard.test.ts tests/pg/pgr3_2_flow.test.ts tests/pg/pgr118_cancelled_rows_hidden.test.ts`
그 다음 맨 위 "이 계약의 커밋 명령" 줄을 그대로 실행한다. REPORT.md 에 "## 고친 뒤" 절을 덧붙여 verify 출력 마지막 25줄과 새 시험 파일의 통과 수(12/12 기대)를 적는다. REPORT.md 는 커밋하지 마라.

## 허용
- §1 새 시험 파일, §2~§5 의 바꿈, verify 실행, 커밋, REPORT.md 작성.

## 금지
- 시험 파일 내용 바꾸기 금지 — §1 새 시험과 §5 에 적힌 곳 밖에서 기대값·단언(toBe·toEqual·toThrow)을 고치거나 지우거나 skip 하지 마라. 시험이 고친 뒤에도 실패하면 출력을 REPORT.md 에 적고 멈춘다.
- cancel/route.ts:35~52 의 405(READ_ONLY_RESOURCE·METHOD_NOT_ALLOWED)·404·route.ts:68~85 의 409(ALREADY_CANCELLED·CONFLICT) 분기 수정·삭제 금지. transition/route.ts 수정 금지.
- `cancellable: true` 줄을 지우거나 false 로 바꾸지 마라. §3 표에 없는 자원에 cancelStatuses 를 넣지 마라.
- src/server/logistics/w4/shipment.ts·src/server/purchasing/order.ts·src/server/sales/returns.ts 수정 금지. 마이그레이션 파일 추가 금지.
- tests/pg/pgr3_0_sql.test.ts 이하 §5 에 없는 기존 시험 수정 금지. --no-verify 금지. owns 밖 파일 수정 금지.
