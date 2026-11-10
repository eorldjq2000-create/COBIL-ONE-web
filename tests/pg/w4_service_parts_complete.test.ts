import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initR8Db, cleanupR8Db, R8Env } from './fixtures/pgr3_8_seed';
import { registerGroupwareService, api } from './fixtures/pgr3_8_helper';
import { createTestToken, makeReq, adminConfig } from './fixtures/pgr3_0_fixture';
import { POST as inventoryMovementsRoute } from '@/app/api/v2/inventory/movements/route';
import { POST as servicePartsRoute } from '@/app/api/v2/service/tickets/[id]/parts/route';
import { POST as serviceCompleteRoute } from '@/app/api/v2/service/tickets/[id]/complete/route';

describe('W4 Service Parts & Complete Edge Cases', () => {
  let env: R8Env;
  let tokenA: string;
  let tokenNoPerm: string;
  let coA: string;
  let client: Client;

  beforeAll(async () => {
    registerGroupwareService();
    env = await initR8Db();
    coA = env.seed.companyAId;
    tokenA = await createTestToken(env.seed.userAId);
    tokenNoPerm = await createTestToken(env.seed.userNoPermId);
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    await inventoryMovementsRoute(makeReq({
      method: 'POST', url: '/api/v2/inventory/movements', token: tokenA, companyId: coA,
      body: { item_id: env.seed.itemId, to_location_id: env.seed.locationId, quantity: 5, unit_price: 10000, movement_type: 'RECEIPT' },
    }));
  });

  afterAll(async () => {
    await client?.end();
    await cleanupR8Db(env?.testDbName);
  });

  async function createTicket(status: 'RECEIVED' | 'ASSIGNED' = 'ASSIGNED'): Promise<string> {
    const res = await api.create('service-tickets', {
      token: tokenA, companyId: coA,
      body: { ticket_no: `ST-${crypto.randomUUID().slice(0, 8)}`, party_id: env.seed.partyId, item_id: env.seed.itemId, subject: '테스트 티켓' },
    });
    const id = res.body.id;
    if (status === 'ASSIGNED') {
      await api.transition('service-tickets', { token: tokenA, companyId: coA, id, body: { from: 'RECEIVED', to: 'TRIAGED' } });
      await api.transition('service-tickets', { token: tokenA, companyId: coA, id, body: { from: 'TRIAGED', to: 'ASSIGNED' } });
    }
    return id;
  }

  it('(a) 재고 5 에 qty 10 -> 409 INSUFFICIENT_STOCK, 부수효과 0, 티켓 상태 유지', async () => {
    const tid = await createTicket('ASSIGNED');
    const res = await servicePartsRoute(
      makeReq({ method: 'POST', url: `/api/v2/service/tickets/${tid}/parts`, token: tokenA, companyId: coA,
        body: { warehouse_id: env.seed.warehouseId, parts: [{ item_id: env.seed.itemId, qty: 10, unit_price: 10000 }] },
      }), { params: Promise.resolve({ id: tid }) }
    );
    expect(res.status).toBe(409);
    expect((await res.json()).error?.code).toBe('INSUFFICIENT_STOCK');
    const u = await client.query('SELECT count(*)::int AS n FROM app.service_part_usage WHERE service_ticket_id = $1', [tid]);
    expect(u.rows[0].n).toBe(0);
    const b = await client.query('SELECT on_hand FROM app.stock_balance WHERE company_id = $1 AND location_id = $2 AND item_id = $3', [coA, env.seed.locationId, env.seed.itemId]);
    expect(Number(b.rows[0].on_hand)).toBe(5);
    const s = await client.query('SELECT status FROM app.service_ticket WHERE id = $1', [tid]);
    expect(s.rows[0].status).toBe('ASSIGNED');
  });

  it('(b) RECEIVED 티켓 부품 -> 409 INVALID_STATE, 부수 효과 0', async () => {
    const tid = await createTicket('RECEIVED');
    const res = await servicePartsRoute(
      makeReq({ method: 'POST', url: `/api/v2/service/tickets/${tid}/parts`, token: tokenA, companyId: coA,
        body: { warehouse_id: env.seed.warehouseId, parts: [{ item_id: env.seed.itemId, qty: 1, unit_price: 10000 }] },
      }), { params: Promise.resolve({ id: tid }) }
    );
    expect(res.status).toBe(409);
    expect((await res.json()).error?.code).toBe('INVALID_STATE');
    const u = await client.query('SELECT count(*)::int AS n FROM app.service_part_usage WHERE service_ticket_id = $1', [tid]);
    expect(u.rows[0].n).toBe(0);
  });

  it('(c) ASSIGNED 티켓 완료 -> 409 INVALID_STATE, service_charge 0행', async () => {
    const tid = await createTicket('ASSIGNED');
    const res = await serviceCompleteRoute(
      makeReq({ method: 'POST', url: `/api/v2/service/tickets/${tid}/complete`, token: tokenA, companyId: coA,
        body: { labor_minutes: 60, labor_rate: 50000 },
      }), { params: Promise.resolve({ id: tid }) }
    );
    expect(res.status).toBe(409);
    expect((await res.json()).error?.code).toBe('INVALID_STATE');
    const ch = await client.query('SELECT count(*)::int AS n FROM app.service_charge WHERE service_ticket_id = $1', [tid]);
    expect(ch.rows[0].n).toBe(0);
  });

  it('(d) 다른 창고 위치 location_id -> 400 LOCATION_MISMATCH, 부수 효과 0', async () => {
    const wh2 = crypto.randomUUID();
    const loc2 = crypto.randomUUID();
    await client.query(`INSERT INTO app.warehouse (id, company_id, code, name, status) VALUES ($1, $2, 'WH-02', '보조창고', 'ACTIVE')`, [wh2, coA]);
    await client.query(`INSERT INTO app.stock_location (id, company_id, warehouse_id, code, name, location_type) VALUES ($1, $2, $3, 'LOC-02', '보조존', 'INTERNAL')`, [loc2, coA, wh2]);

    const tid = await createTicket('ASSIGNED');
    const res = await servicePartsRoute(
      makeReq({ method: 'POST', url: `/api/v2/service/tickets/${tid}/parts`, token: tokenA, companyId: coA,
        body: { warehouse_id: env.seed.warehouseId, location_id: loc2, parts: [{ item_id: env.seed.itemId, qty: 1, unit_price: 10000 }] },
      }), { params: Promise.resolve({ id: tid }) }
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error?.code).toBe('LOCATION_MISMATCH');
    const u = await client.query('SELECT count(*)::int AS n FROM app.service_part_usage WHERE service_ticket_id = $1', [tid]);
    expect(u.rows[0].n).toBe(0);
  });

  it('(e) 같은 멱등키·같은 본문 재전송 -> 같은 응답, part_usage 1행·on_hand 1 감소만', async () => {
    const tid = await createTicket('ASSIGNED');
    const idemKey = `idem-test-e-${crypto.randomUUID()}`;
    const payload = { warehouse_id: env.seed.warehouseId, parts: [{ item_id: env.seed.itemId, qty: 1, unit_price: 10000 }] };
    const req1 = makeReq({ method: 'POST', url: `/api/v2/service/tickets/${tid}/parts`, token: tokenA, companyId: coA, body: payload, idemKey });
    const res1 = await servicePartsRoute(req1, { params: Promise.resolve({ id: tid }) });
    expect(res1.status).toBe(200);
    const body1 = await res1.json();

    const req2 = makeReq({ method: 'POST', url: `/api/v2/service/tickets/${tid}/parts`, token: tokenA, companyId: coA, body: payload, idemKey });
    const res2 = await servicePartsRoute(req2, { params: Promise.resolve({ id: tid }) });
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.ticket.id).toBe(body1.ticket.id);
    expect(body2.part_usages.length).toBe(1);

    const u = await client.query('SELECT count(*)::int AS n FROM app.service_part_usage WHERE service_ticket_id = $1', [tid]);
    expect(u.rows[0].n).toBe(1);
    const b = await client.query('SELECT on_hand FROM app.stock_balance WHERE company_id = $1 AND location_id = $2 AND item_id = $3', [coA, env.seed.locationId, env.seed.itemId]);
    expect(Number(b.rows[0].on_hand)).toBe(4);
  });

  it('(f) 부품 2개 중 두 번째만 재고 부족 -> 409, 첫 번째 출고 롤백', async () => {
    const tid = await createTicket('ASSIGNED');
    const res = await servicePartsRoute(
      makeReq({ method: 'POST', url: `/api/v2/service/tickets/${tid}/parts`, token: tokenA, companyId: coA,
        body: { warehouse_id: env.seed.warehouseId, parts: [
          { item_id: env.seed.itemId, qty: 1, unit_price: 10000 },
          { item_id: env.seed.itemId, qty: 999, unit_price: 10000 },
        ] },
      }), { params: Promise.resolve({ id: tid }) }
    );
    expect(res.status).toBe(409);
    expect((await res.json()).error?.code).toBe('INSUFFICIENT_STOCK');
    const u = await client.query('SELECT count(*)::int AS n FROM app.service_part_usage WHERE service_ticket_id = $1', [tid]);
    expect(u.rows[0].n).toBe(0);
    const b = await client.query('SELECT on_hand FROM app.stock_balance WHERE company_id = $1 AND location_id = $2 AND item_id = $3', [coA, env.seed.locationId, env.seed.itemId]);
    expect(Number(b.rows[0].on_hand)).toBe(4);
  });

  it('(g) userNoPermId -> 403, 부수 효과 0', async () => {
    const tid = await createTicket('ASSIGNED');
    const res = await servicePartsRoute(
      makeReq({ method: 'POST', url: `/api/v2/service/tickets/${tid}/parts`, token: tokenNoPerm, companyId: coA,
        body: { warehouse_id: env.seed.warehouseId, parts: [{ item_id: env.seed.itemId, qty: 1, unit_price: 10000 }] },
      }), { params: Promise.resolve({ id: tid }) }
    );
    expect(res.status).toBe(403);
    expect((await res.json()).error?.code).toBe('FORBIDDEN');
    const u = await client.query('SELECT count(*)::int AS n FROM app.service_part_usage WHERE service_ticket_id = $1', [tid]);
    expect(u.rows[0].n).toBe(0);
  });

  it('(h) labor_minutes -1 -> 400 VALIDATION_ERROR', async () => {
    const tid = await createTicket('ASSIGNED');
    const res = await serviceCompleteRoute(
      makeReq({ method: 'POST', url: `/api/v2/service/tickets/${tid}/complete`, token: tokenA, companyId: coA,
        body: { labor_minutes: -1, labor_rate: 50000 },
      }), { params: Promise.resolve({ id: tid }) }
    );
    expect(res.status).toBe(400);
    expect((await res.json()).error?.code).toBe('VALIDATION_ERROR');
  });
});
