import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initR8Db, cleanupR8Db, R8Env } from './fixtures/pgr3_8_seed';
import { registerGroupwareService, api } from './fixtures/pgr3_8_helper';
import { createTestToken, makeReq, adminConfig } from './fixtures/pgr3_0_fixture';
import { POST as inventoryMovementsRoute } from '@/app/api/v2/inventory/movements/route';
import { POST as servicePartsRoute } from '@/app/api/v2/service/tickets/[id]/parts/route';
import { POST as serviceCompleteRoute } from '@/app/api/v2/service/tickets/[id]/complete/route';

describe('W4 Q-U8: 고객 A/S 접수·보증판정 및 생명주기 연결 (PG 통합)', () => {
  let env: R8Env;
  let tokenA: string;
  let coA: string;

  beforeAll(async () => {
    registerGroupwareService();
    env = await initR8Db();
    coA = env.seed.companyAId;
    tokenA = await createTestToken(env.seed.userAId);
  });

  afterAll(async () => {
    await cleanupR8Db(env?.testDbName);
  });

  it('should verify warranty from v2, create service ticket, assign, and process parts/completion', async () => {
    // 1. 보증 계약 조회 (GET /api/v2/r/warranty-contracts)
    const warrantyRes = await api.list('warranty-contracts', {
      token: tokenA,
      companyId: coA,
      search: { party_id: env.seed.partyId, item_id: env.seed.itemId },
    });
    expect(warrantyRes.status).toBe(200);

    // 2. 서비스 티켓 목록 조회 (GET /api/v2/r/service-tickets)
    const ticketRes = await api.list('service-tickets', {
      token: tokenA,
      companyId: coA,
    });
    expect(ticketRes.status).toBe(200);

    // 3. 신규 서비스 티켓 접수 (POST /api/v2/r/service-tickets)
    const createTicketRes = await api.create('service-tickets', {
      token: tokenA,
      companyId: coA,
      body: {
        ticket_no: `ST-${crypto.randomUUID().slice(0, 8)}`,
        party_id: env.seed.partyId,
        item_id: env.seed.itemId,
        subject: '테스트 A/S 접수 티켓',
      },
    });
    expect(createTicketRes.status).toBe(201);
    const ticketId = createTicketRes.body.id;

    // 4. 기사 배정 전이 (RECEIVED -> TRIAGED -> ASSIGNED)
    const client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    const t1 = await api.transition('service-tickets', {
      token: tokenA,
      companyId: coA,
      id: ticketId,
      body: { from: 'RECEIVED', to: 'TRIAGED' },
    });
    expect(t1.status).toBe(200);
    const s1 = await client.query('SELECT status FROM app.service_ticket WHERE id = $1', [ticketId]);
    expect(s1.rows[0].status).toBe('TRIAGED');

    const t2 = await api.transition('service-tickets', {
      token: tokenA,
      companyId: coA,
      id: ticketId,
      body: { from: 'TRIAGED', to: 'ASSIGNED' },
    });
    expect(t2.status).toBe(200);
    const s2 = await client.query('SELECT status FROM app.service_ticket WHERE id = $1', [ticketId]);
    expect(s2.rows[0].status).toBe('ASSIGNED');

    // 5. 재고 입고 준비 (RECEIPT 5개)
    const receiptRes = await inventoryMovementsRoute(
      makeReq({
        method: 'POST',
        url: '/api/v2/inventory/movements',
        token: tokenA,
        companyId: coA,
        body: {
          item_id: env.seed.itemId,
          to_location_id: env.seed.locationId,
          quantity: 5,
          unit_price: 10000,
          movement_type: 'RECEIPT',
        },
      })
    );
    expect(receiptRes.status).toBe(201);

    // 6. 부품 출고 원자 전이 (POST /api/v2/service/tickets/${id}/parts)
    const partsRes = await servicePartsRoute(
      makeReq({
        method: 'POST',
        url: `/api/v2/service/tickets/${ticketId}/parts`,
        token: tokenA,
        companyId: coA,
        body: {
          warehouse_id: env.seed.warehouseId,
          parts: [{ item_id: env.seed.itemId, qty: 1, unit_price: 10000 }],
        },
      }),
      { params: Promise.resolve({ id: ticketId }) }
    );
    expect(partsRes.status).toBe(200);
    const partsBody = await partsRes.json();
    expect(partsBody.ticket.status).toBe('IN_SERVICE');
    expect(partsBody.part_usages.length).toBe(1);

    const balRes = await client.query(
      `SELECT on_hand FROM app.stock_balance WHERE company_id = $1 AND location_id = $2 AND item_id = $3`,
      [coA, env.seed.locationId, env.seed.itemId]
    );
    expect(Number(balRes.rows[0].on_hand)).toBe(4);

    // 7. 수리 완료 처리 (POST /api/v2/service/tickets/${id}/complete)
    const completeRes = await serviceCompleteRoute(
      makeReq({
        method: 'POST',
        url: `/api/v2/service/tickets/${ticketId}/complete`,
        token: tokenA,
        companyId: coA,
        body: { labor_minutes: 60, labor_rate: 50000 },
      }),
      { params: Promise.resolve({ id: ticketId }) }
    );
    expect(completeRes.status).toBe(200);
    const completeBody = await completeRes.json();
    expect(completeBody.ticket.status).toBe('COMPLETED');
    expect(completeBody.labor_charge).not.toBeNull();
    expect(Number(completeBody.labor_charge.amount_krw)).toBe(50000);
    expect(Number(completeBody.labor_charge.tax_amount_krw)).toBe(5000);

    const chargeRes = await client.query(
      `SELECT charge_type, amount_krw, tax_amount_krw FROM app.service_charge WHERE company_id = $1 AND service_ticket_id = $2`,
      [coA, ticketId]
    );
    expect(chargeRes.rows.length).toBe(1);
    expect(chargeRes.rows[0].charge_type).toBe('LABOR');
    expect(Number(chargeRes.rows[0].amount_krw)).toBe(50000);
    expect(Number(chargeRes.rows[0].tax_amount_krw)).toBe(5000);

    await client.end();
  });
});
