import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import { initPlanEnv, PlanEnv } from './fixtures/pgr3_4_seed';
import { runFlow, checkHidden, makeTokens, Tokens } from './fixtures/pgr3_4_flow';

describe('PGR3-4 §11 수요예측·MPS·MRP·CRP: MPS 계획 흐름', () => {
  let env: PlanEnv;
  let tokens: Tokens;

  beforeAll(async () => {
    env = await initPlanEnv('mrp');
    tokens = await makeTokens(env);
  });
  afterAll(async () => {
    await cleanupTestDb(env.testDbName);
  });

  it('MPS 계획: 생성→목록→단건→수정→전이→불허 전이 400→취소와 거부 경로', async () => {
    await runFlow(env, tokens, {
      resource: 'mps-plans',
      table: 'mps_plan',
      createBody: { version_no: 'V1', horizon_start: '2026-01-01', horizon_end: '2026-03-31' },
      patchBody: { horizon_end: '2026-06-30' },
      // pg date 는 서버 시간대의 Date 로 직렬화되므로 로컬 자정과 비교한다.
      checkPatched: (row) =>
        expect(new Date(row.horizon_end).getTime()).toBe(new Date(2026, 5, 30).getTime()),
      initialStatus: 'DRAFT',
      transition: { from: 'DRAFT', to: 'RUNNING', badFrom: 'DRAFT', badTo: 'RELEASED' },
      readOnlyResource: { resource: 'wip-events', table: 'wip_event' },
    });
  });

  it('MRP 런: input_snapshot 은 응답에 없고 DB 에는 있다', async () => {
    await checkHidden(env, tokens, 'mrp-runs', 'mrp_run', {
      idempotency_key: 'run-1',
      basis_at: '2026-01-01T00:00:00Z',
      input_snapshot: { stock: 'snapshot' },
    }, 'input_snapshot');
  });
});
