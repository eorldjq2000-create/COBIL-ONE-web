import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import { initPlanEnv, PlanEnv } from './fixtures/pgr3_4_seed';
import { runFlow, checkHidden, makeTokens, Tokens } from './fixtures/pgr3_4_flow';

describe('PGR3-4 §9 생산: 생산오더 흐름', () => {
  let env: PlanEnv;
  let tokens: Tokens;

  beforeAll(async () => {
    env = await initPlanEnv('prod');
    tokens = await makeTokens(env);
  });
  afterAll(async () => {
    await cleanupTestDb(env.testDbName);
  });

  it('생산오더: 생성→목록→단건→수정→전이→불허 전이 400→취소와 거부 경로', async () => {
    await runFlow(env, tokens, {
      resource: 'production-orders',
      table: 'production_order',
      createBody: {
        item_id: env.seed.itemId,
        bom_id: env.bomId,
        routing_id: env.routingId,
        planned_quantity: '10',
        due_date: '2026-12-31',
      },
      patchBody: { planned_quantity: '12.5' },
      checkPatched: (row) => expect(Number(row.planned_quantity)).toBe(12.5),
      initialStatus: 'PLANNED',
      docPrefix: 'PRD',
      transition: { from: 'PLANNED', to: 'RELEASED', badFrom: 'PLANNED', badTo: 'COMPLETED' },
      readOnlyResource: { resource: 'bom-components', table: 'bom_component' },
    });
  });

  it('원가런: input_snapshot 은 응답에 없고 DB 에는 있다 + CST 문서번호', async () => {
    await checkHidden(env, tokens, 'cost-runs', 'cost_run', {
      period_start: '2026-01-01',
      period_end: '2026-01-31',
      input_snapshot: { orders: 3 },
      formula_version: 'v1',
    }, 'input_snapshot');
  });
});
