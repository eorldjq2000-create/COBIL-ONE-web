import crypto from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { initPg81, api, withAdmin, type Pg81Env } from './fixtures/pgr8_r1_fixture';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';

describe('PGR8-R1 개인정보·비밀 입력 차단', () => {
  let env: Pg81Env;
  beforeAll(async () => { env = await initPg81('pgr8_r1_privacy'); });
  afterAll(async () => { await cleanupTestDb(env?.testDbName); });

  it.each(['purchase-requisitions', 'sales-quotations', 'items', 'sample-requests'])(
    '%s: 정의하지 않은 원문 필드는 400, 업무 행에 저장되지 않는다', async (resource) => {
      const payloads: Record<string, object> = {
        'purchase-requisitions': { request_date: '2026-11-08' },
        'sales-quotations': { party_id: env.seed.partyId, quotation_date: '2026-11-08' },
        items: { sku: crypto.randomUUID(), name: '품목', base_uom_id: env.seed.uomId, tracking_type: 'NONE' },
        'sample-requests': { party_id: env.seed.partyId, item_id: env.seed.itemId,
          quantity: '1', requested_on: '2026-11-08' },
      };
      const tables: Record<string, string> = { 'purchase-requisitions': 'purchase_requisition',
        'sales-quotations': 'sales_quotation', items: 'item', 'sample-requests': 'sample_request' };
      const table = tables[resource];
      const count = () => withAdmin(env, (c) => c.query(`select count(*)::int as n from app.${table}`));
      const before = (await count()).rows[0].n;
      for (const field of ['phone', 'email', 'resident_number', 'account_number', 'secret_token']) {
        const response = await api('POST', resource, {
          token: env.tokenA, companyId: env.seed.companyAId,
          body: { ...payloads[resource], [field]: 'RAW-PRIVATE-TEST-VALUE' },
        });
        expect(response.status).toBe(400);
        expect(JSON.stringify(response.json)).not.toContain('RAW-PRIVATE-TEST-VALUE');
      }
      expect((await count()).rows[0].n).toBe(before);
    },
  );
});
