import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initSalesTestDb, cleanupSalesTestDb, type SalesTestEnv } from './fixtures/w4_s_db';
import {
  callCreateSalesOrder,
  callGetSalesOrder,
  callActContract,
} from './fixtures/w4_s_api';

describe('W4 S-S: 회사 간 테넌트 격리(BOLA) 및 무권한 접근 차단', () => {
  let env: SalesTestEnv;
  let orderAId: string;

  beforeAll(async () => {
    env = await initSalesTestDb('w4_s_scope');

    // 회사 A의 수주 생성
    const orderRes = await callCreateSalesOrder({
      token: env.tokenA,
      companyId: env.seed.companyAId,
      branchId: env.seed.branchAId,
      body: {
        party_id: env.seed.partyId,
        lines: [{ item_id: env.seed.itemId, quantity: 3, unit_price: 10000 }],
      },
    });
    orderAId = orderRes.body.order.id;
  });

  afterAll(async () => {
    await cleanupSalesTestDb(env);
  });

  it('회사 B의 사용자가 회사 A의 수주 조회 시 404 차단', async () => {
    const crossRes = await callGetSalesOrder(orderAId, {
      token: env.tokenB,
      companyId: env.seed.companyBId,
    });
    expect(crossRes.status).toBe(404);
  });

  it('권한이 없는 멤버(UserNoPerm)가 수주 생성 시 403 거부', async () => {
    const noPermRes = await callCreateSalesOrder({
      token: env.tokenNoPerm,
      companyId: env.seed.companyAId,
      branchId: env.seed.branchAId,
      body: {
        party_id: env.seed.partyId,
        lines: [{ item_id: env.seed.itemId, quantity: 1, unit_price: 1000 }],
      },
    });
    expect(noPermRes.status).toBe(403);
  });

  it('회사 A 토큰으로 헤더에 회사 B ID 전송 시 활성 멤버십 부재로 403 차단', async () => {
    const forgedRes = await callCreateSalesOrder({
      token: env.tokenA,
      companyId: env.seed.companyBId,
      body: {
        party_id: env.seed.partyId,
        lines: [{ item_id: env.seed.itemId, quantity: 1, unit_price: 1000 }],
      },
    });
    expect(forgedRes.status).toBe(403);
  });

  it('타사의 계약 ID에 대해 변경(Act) 시도 시 404 차단', async () => {
    const badContractRes = await callActContract(crypto.randomUUID(), {
      token: env.tokenA,
      companyId: env.seed.companyAId,
      body: { action: 'ACTIVATE' },
    });
    expect(badContractRes.status).toBe(404);
  });
});
