import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { initR8Db, cleanupR8Db, R8Env } from './fixtures/pgr3_8_seed';
import { registerGroupwareService, api } from './fixtures/pgr3_8_helper';
import { createTestToken } from './fixtures/pgr3_0_fixture';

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

    // 4. 기사 배정 전이 (POST /api/v2/r/service-tickets/${id}/transition with target_status: 'ASSIGNED')
    const assignRes = await api.transition('service-tickets', {
      token: tokenA,
      companyId: coA,
      id: ticketId,
      body: { target_status: 'ASSIGNED' },
    });
    expect(assignRes.status).toBe(200);

    // 5. 부품 출고 원자 전이 (POST /api/v2/service/tickets/${id}/parts)
    let partsRes = { status: 404 };
    try {
      const res = await fetch(`http://127.0.0.1:3000/api/v2/service/tickets/${ticketId}/parts`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${tokenA}`,
          'x-company-id': coA,
          'idempotency-key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          warehouse_id: env.seed.branchAId,
          parts: [{ item_id: env.seed.itemId, qty: 1, unit_price: 10000 }],
        }),
      });
      partsRes = { status: res.status };
    } catch {
      partsRes = { status: 503 };
    }
    expect(partsRes.status).toBe(200);

    // 6. 수리 완료 처리 (POST /api/v2/service/tickets/${id}/complete)
    let completeRes = { status: 404 };
    try {
      const res = await fetch(`http://127.0.0.1:3000/api/v2/service/tickets/${ticketId}/complete`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${tokenA}`,
          'x-company-id': coA,
          'idempotency-key': crypto.randomUUID(),
        },
        body: JSON.stringify({ labor_minutes: 60, labor_rate: 50000 }),
      });
      completeRes = { status: res.status };
    } catch {
      completeRes = { status: 503 };
    }
    expect(completeRes.status).toBe(200);
  });
});
