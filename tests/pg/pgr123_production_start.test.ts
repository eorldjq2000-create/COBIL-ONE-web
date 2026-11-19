import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cleanupTestDb, makeReq } from './fixtures/pgr3_0_fixture';
import { initPlanEnv, readRow, PlanEnv } from './fixtures/pgr3_4_seed';
import { makeTokens, Tokens } from './fixtures/pgr3_4_flow';
import { POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { getResource } from '../../src/server/resources';

// PGR123: 화면의 생산 시작은 계획 상태에서 한 번에 IN_PROGRESS 로 간다. 완료는 전용 경로
// (/api/v2/production/[id]/complete)만 — 범용 전이로 COMPLETED 가 되면 산출 확인을 건너뛴다.
const params = (resource: string, id?: string) => ({
  params: Promise.resolve(id ? { resource, id } : { resource }),
});

describe('PGR123 생산오더 시작·범용 완료 금지', () => {
  let env: PlanEnv;
  let t: Tokens;
  const move = (id: string, from: string, to: string) =>
    transitionResource(
      makeReq({
        method: 'POST', url: `/api/v2/r/production-orders/${id}/transition`, token: t.tokenA,
        companyId: env.seed.companyAId, body: { from, to },
      }),
      params('production-orders', id)
    );

  beforeAll(async () => {
    env = await initPlanEnv('pgr123');
    t = await makeTokens(env);
  }, 120_000);
  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('생산오더 범용 전이 표가 정해진 값이다', () => {
    expect(getResource('production-orders')?.transitions).toEqual({
      PLANNED: ['RELEASED', 'IN_PROGRESS'],
      RELEASED: ['IN_PROGRESS'],
      IN_PROGRESS: ['CANCELLED'],
    });
  });

  it('계획 상태 오더는 바로 IN_PROGRESS 가 되고, 범용 전이로 COMPLETED 는 거부된다', async () => {
    const created = await createResource(
      makeReq({
        method: 'POST', url: '/api/v2/r/production-orders', token: t.tokenA, companyId: env.seed.companyAId,
        body: {
          item_id: env.seed.itemId,
          bom_id: env.bomId,
          routing_id: env.routingId,
          planned_quantity: '10',
          due_date: '2026-12-31',
        },
      }),
      params('production-orders')
    );
    expect(created.status).toBe(201);
    const id = (await created.json()).id as string;

    const start = await move(id, 'PLANNED', 'IN_PROGRESS');
    expect(start.status).toBe(200);
    expect((await start.json()).status).toBe('IN_PROGRESS');
    expect((await readRow(env.testDbName, 'production_order', id)).status).toBe('IN_PROGRESS');

    const done = await move(id, 'IN_PROGRESS', 'COMPLETED');
    expect(done.status).toBe(400);
    expect((await done.json()).error?.code).toBe('TRANSITION_NOT_ALLOWED');
    expect((await readRow(env.testDbName, 'production_order', id)).status).toBe('IN_PROGRESS');
  });
});
