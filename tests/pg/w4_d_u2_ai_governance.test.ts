import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { initKpiEnv, closeKpiEnv, type KpiEnv } from './fixtures/pgr7_kpi_env';
import { GET as getAiUsage } from '@/app/api/v2/ai/usage/route';
import { recordAiUsage } from '@/server/ai/w4/usage';

describe('W4 D-U2: AI Governance 관제소 Backend Integration Tests (PG)', () => {
  let env: KpiEnv;

  beforeAll(async () => {
    env = await initKpiEnv();
  });

  afterAll(async () => {
    await closeKpiEnv(env);
  });

  function makeReq(urlStr: string, companyId: string, token: string) {
    return new Request(urlStr, {
      method: 'GET',
      headers: {
        authorization: `Bearer ${token}`,
        'x-company-id': companyId,
      },
    });
  }

  it('GET /api/v2/ai/usage - 테넌트 격리 및 사용량 요약 DTO 반환 검증', async () => {
    const compA = env.seed.companyAId;
    const compB = env.seed.companyBId;

    // Company A 사용량 기록
    await recordAiUsage(env.db as any, compA, {
      model: 'gemini-1.5-pro',
      inputTokens: 500,
      outputTokens: 250,
      costKrw: 80,
      idempotencyKey: `u2-compA-${Date.now()}`,
    });

    // Company B 사용량 기록
    await recordAiUsage(env.db as any, compB, {
      model: 'gemini-1.5-flash',
      inputTokens: 3000,
      outputTokens: 1500,
      costKrw: 120,
      idempotencyKey: `u2-compB-${Date.now()}`,
    });

    // Company A로 요청
    const reqA = makeReq('http://localhost/api/v2/ai/usage', compA, env.tokenA);
    const resA = await getAiUsage(reqA);
    expect(resA.status).toBe(200);
    const bodyA = await resA.json();

    expect(bodyA.total_requests).toBeGreaterThanOrEqual(1);
    expect(BigInt(bodyA.total_input_tokens)).toBeGreaterThanOrEqual(500n);
    expect(bodyA.by_model['gemini-1.5-pro']).toBeDefined();

    // Company B로 요청
    const reqB = makeReq('http://localhost/api/v2/ai/usage', compB, env.tokenB);
    const resB = await getAiUsage(reqB);
    expect(resB.status).toBe(200);
    const bodyB = await resB.json();

    expect(bodyB.total_requests).toBeGreaterThanOrEqual(1);
    expect(BigInt(bodyB.total_input_tokens)).toBeGreaterThanOrEqual(3000n);
    expect(bodyB.by_model['gemini-1.5-flash']).toBeDefined();
  });

  it('GET /api/v2/ai/usage - 타 테넌트 침범 방지(BOLA 차단)', async () => {
    // 토큰은 A인데 헤더로 B 회사 ID를 전송하면 인가 거부(403)
    const reqBOLA = makeReq('http://localhost/api/v2/ai/usage', env.seed.companyBId, env.tokenA);
    const resBOLA = await getAiUsage(reqBOLA);
    expect(resBOLA.status).toBe(403);
  });
});
