import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { cleanupTestDb } from './fixtures/pgr3_0_fixture';
import { initPlanEnv, PlanEnv } from './fixtures/pgr3_4_seed';
import { runFlow, makeTokens, Tokens } from './fixtures/pgr3_4_flow';

describe('PGR3-4 §13 설비·금형·예방보전: 정비오더 흐름', () => {
  let env: PlanEnv;
  let tokens: Tokens;

  beforeAll(async () => {
    env = await initPlanEnv('equip');
    tokens = await makeTokens(env);
  });
  afterAll(async () => {
    await cleanupTestDb(env.testDbName);
  });

  it('정비오더: 생성→목록→단건→수정→전이→불허 전이 400→취소와 거부 경로', async () => {
    await runFlow(env, tokens, {
      resource: 'maintenance-work-orders',
      table: 'maintenance_work_order',
      createBody: { equipment_id: env.equipmentId, scheduled_at: '2026-11-10T09:00:00+09:00' },
      patchBody: { scheduled_at: '2026-11-11T09:00:00+09:00' },
      checkPatched: (row) =>
        expect(new Date(row.scheduled_at).getTime()).toBe(Date.parse('2026-11-11T09:00:00+09:00')),
      initialStatus: 'PLANNED',
      docPrefix: 'MWO',
      transition: { from: 'PLANNED', to: 'RELEASED', badFrom: 'PLANNED', badTo: 'COMPLETED' },
      readOnlyResource: { resource: 'wip-events', table: 'wip_event' },
    });
  });
});
