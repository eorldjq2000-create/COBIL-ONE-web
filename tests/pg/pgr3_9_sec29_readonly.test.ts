import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  TestEnv,
  adminConfig,
} from './fixtures/pgr3_0_fixture';
import { registerResources, getResource } from '../../src/server/resources';
import { billingResources } from '../../src/server/resources/domains/subscription_ai_portal_billing';
import { payResources } from '../../src/server/resources/domains/subscription_ai_portal_pay';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { PATCH as updateResource } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { POST as cancelResource } from '../../src/app/api/v2/r/[resource]/[id]/cancel/route';
import { seedPgr39Data } from './fixtures/pgr3_9_seed';

const sec29Resources = [...billingResources, ...payResources];

describe('PGR3-9: 29절 구독·결제 readOnly 전수 방어 테스트', () => {
  let env: TestEnv;
  let tokenA: string;
  let client: Client;

  beforeAll(async () => {
    env = await initTestDb('pgr3_9_sec29');
    tokenA = await createTestToken(env.seed.userAId);

    if (!getResource('billing-accounts')) {
      registerResources(sec29Resources);
    }

    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await seedPgr39Data(client, env.seed);
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('29절의 모든 자원(13개)은 readOnly이며 POST·PATCH·transition·cancel 시 405 및 DB 변화 0', async () => {
    expect(sec29Resources.length).toBe(13);

    // 각 테이블의 시작 행 수 측정
    const countsBefore = new Map<string, number>();
    for (const r of sec29Resources) {
      const res = await client.query(`SELECT COUNT(*)::int AS cnt FROM app."${r.table}"`);
      countsBefore.set(r.table, res.rows[0].cnt);
    }

    for (const r of sec29Resources) {
      const fakeId = crypto.randomUUID();

      // 1. POST
      const postReq = makeReq({
        method: 'POST',
        url: `/api/v2/r/${r.name}`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {},
      });
      const postRes = await createResource(postReq, {
        params: Promise.resolve({ resource: r.name }),
      });
      expect(postRes.status).toBe(405);
      const postJson = await postRes.json();
      expect(postJson.error?.code).toBe('READ_ONLY_RESOURCE');

      // 2. PATCH
      const patchReq = makeReq({
        method: 'PATCH',
        url: `/api/v2/r/${r.name}/${fakeId}`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { row_version: 1 },
      });
      const patchRes = await updateResource(patchReq, {
        params: Promise.resolve({ resource: r.name, id: fakeId }),
      });
      expect(patchRes.status).toBe(405);
      const patchJson = await patchRes.json();
      expect(patchJson.error?.code).toBe('READ_ONLY_RESOURCE');

      // 3. Transition
      const transReq = makeReq({
        method: 'POST',
        url: `/api/v2/r/${r.name}/${fakeId}/transition`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { from: 'A', to: 'B' },
      });
      const transRes = await transitionResource(transReq, {
        params: Promise.resolve({ resource: r.name, id: fakeId }),
      });
      expect(transRes.status).toBe(405);
      const transJson = await transRes.json();
      expect(transJson.error?.code).toBe('READ_ONLY_RESOURCE');

      // 4. Cancel
      const cancelReq = makeReq({
        method: 'POST',
        url: `/api/v2/r/${r.name}/${fakeId}/cancel`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { reason: '사유' },
      });
      const cancelRes = await cancelResource(cancelReq, {
        params: Promise.resolve({ resource: r.name, id: fakeId }),
      });
      expect(cancelRes.status).toBe(405);
    }

    // 각 테이블의 종료 행 수 측정 및 delta = 0 단언
    for (const r of sec29Resources) {
      const res = await client.query(`SELECT COUNT(*)::int AS cnt FROM app."${r.table}"`);
      const before = countsBefore.get(r.table);
      expect(res.rows[0].cnt).toBe(before);
    }
  });
});
