import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initKpiEnv, closeKpiEnv, type KpiEnv } from './fixtures/pgr7_kpi_env';
import { recordAiUsage, getAiUsageSummary } from '@/server/ai/w4/usage';
import { reconcileAiUsage } from '@/server/ai/w4/reconcile';
import { withRequest } from '@/server/db/withRequest';

describe('W4 AI Usage Ledger & Idempotency Tests (PG)', () => {
  let env: KpiEnv;

  beforeAll(async () => {
    env = await initKpiEnv();
  });

  afterAll(async () => {
    await closeKpiEnv(env);
  });

  it('동일한 멱등성 키(idempotency_key)로 재전송 시 원장에 중복 과금 행이 생성되지 않는다', async () => {
    const companyId = env.seed.companyAId;
    const idemKey = `test-usage-idem-${Date.now()}`;

    // 첫 번째 원장 기록
    const rec1 = await recordAiUsage(env.db as any, companyId, {
      model: 'gemini-1.5-pro',
      inputTokens: 100,
      outputTokens: 200,
      costKrw: 50,
      idempotencyKey: idemKey,
    });
    expect(rec1).toBeDefined();
    expect(rec1.idempotency_key).toBe(idemKey);

    // 동일 키 재전송
    const rec2 = await recordAiUsage(env.db as any, companyId, {
      model: 'gemini-1.5-pro',
      inputTokens: 100,
      outputTokens: 200,
      costKrw: 50,
      idempotencyKey: idemKey,
    });
    expect(rec2).toBeDefined();
    expect(rec2.id).toBe(rec1.id);

    // DB 조회: 해당 키로 생성된 행이 정확히 1건인지 검증
    const checkRes = await env.db.query(
      `SELECT count(*)::int AS count FROM app.ai_usage_ledger WHERE company_id = $1 AND idempotency_key = $2`,
      [companyId, idemKey]
    );
    expect(checkRes.rows[0].count).toBe(1);
  });

  it('동시 토큰 경합 발생 시 원자적 멱등 보장 (중복 과금 0)', async () => {
    const companyId = env.seed.companyAId;
    const raceKey = `test-race-idem-${Date.now()}`;

    // 5개 동시 요청 (withRequest 경유)
    const promises = Array.from({ length: 5 }).map(() =>
      withRequest(
        { user_id: env.seed.userAId, companyId, branchId: null },
        async (client) => {
          return await recordAiUsage(client, companyId, {
            model: 'gemini-1.5-flash',
            inputTokens: 50,
            outputTokens: 50,
            costKrw: 15,
            idempotencyKey: raceKey,
          });
        }
      )
    );

    await Promise.all(promises);

    const checkRes = await env.db.query(
      `SELECT count(*)::int AS count FROM app.ai_usage_ledger WHERE company_id = $1 AND idempotency_key = $2`,
      [companyId, raceKey]
    );
    expect(checkRes.rows[0].count).toBe(1);
  });

  it('사용량 요약(getAiUsageSummary) 집계 및 모델별 분할 검증', async () => {
    const companyId = env.seed.companyAId;
    const keyA = `usage-summary-a-${Date.now()}`;
    const keyB = `usage-summary-b-${Date.now()}`;

    await recordAiUsage(env.db as any, companyId, {
      model: 'gemini-1.5-pro',
      inputTokens: 1000,
      outputTokens: 500,
      costKrw: 200,
      idempotencyKey: keyA,
    });

    await recordAiUsage(env.db as any, companyId, {
      model: 'gemini-1.5-flash',
      inputTokens: 2000,
      outputTokens: 1000,
      costKrw: 100,
      idempotencyKey: keyB,
    });

    const summary = await getAiUsageSummary(env.db as any, companyId);
    expect(summary.total_requests).toBeGreaterThanOrEqual(2);
    expect(BigInt(summary.total_input_tokens)).toBeGreaterThanOrEqual(3000n);
    expect(BigInt(summary.total_output_tokens)).toBeGreaterThanOrEqual(1500n);
    expect(BigInt(summary.total_cost_krw)).toBeGreaterThanOrEqual(300n);
    expect(summary.by_model['gemini-1.5-pro']).toBeDefined();
    expect(summary.by_model['gemini-1.5-flash']).toBeDefined();
  });

  it('대사(reconcileAiUsage) 검증: 미청구 COMPLETED 상호작용 식별', async () => {
    const companyId = env.seed.companyAId;
    const ins = await env.db.query(
      `INSERT INTO app.ai_interaction (
         company_id, policy_id, purpose, model, redaction_summary, status
       ) VALUES (
         $1, '00000000-0000-0000-0000-000000000001', 'TEST', 'gemini-1.5-pro', '{}'::jsonb, 'COMPLETED'
       ) RETURNING id`,
      [companyId]
    );
    const unbilledId = ins.rows[0].id;

    const reconcileResult = await reconcileAiUsage(env.db as any, companyId);
    expect(reconcileResult.orphaned_interactions_count).toBeGreaterThanOrEqual(1);
    expect(reconcileResult.details.orphaned_interaction_ids).toContain(unbilledId);
  });
});
