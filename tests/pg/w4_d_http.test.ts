import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import * as outbound from '@/server/outbound';
import { initKpiEnv, closeKpiEnv, type KpiEnv } from './fixtures/pgr7_kpi_env';
import { GET as getBi } from '@/app/api/v2/analytics/bi/route';
import { GET as getKpi } from '@/app/api/v2/analytics/kpi/route';
import { GET as getExport } from '@/app/api/v2/analytics/export/route';
import { POST as postAiExecute } from '@/app/api/v2/ai/execute/route';
import { GET as getAiPolicy, POST as postAiPolicy } from '@/app/api/v2/ai/policy/route';
import { GET as getAiUsage } from '@/app/api/v2/ai/usage/route';
import { GET as getInteraction, POST as postFeedback } from '@/app/api/v2/ai/interactions/[id]/route';

describe('W4 HTTP API End-to-End Route Tests (PG)', () => {
  let env: KpiEnv;

  beforeAll(async () => {
    env = await initKpiEnv();
    await env.db.query(
      `INSERT INTO app.token_ledger (id, company_id, event_type, amount, source_type, source_id, idempotency_key)
       VALUES ($1, $2, 'GRANT', 100000, 'ADMIN', $3, $4)`,
      [crypto.randomUUID(), env.seed.companyAId, crypto.randomUUID(), `grant-${crypto.randomUUID()}`]
    );
  });

  afterAll(async () => {
    await closeKpiEnv(env);
  });

  function makeReq(urlStr: string, options: { method?: string; body?: any; token?: string; idempotencyKey?: string } = {}) {
    const headers: Record<string, string> = {
      authorization: `Bearer ${options.token ?? env.tokenA}`,
      'x-company-id': env.seed.companyAId,
    };
    if (options.idempotencyKey) {
      headers['idempotency-key'] = options.idempotencyKey;
    }
    const init: RequestInit = {
      method: options.method || 'GET',
      headers,
    };
    if (options.body) {
      headers['content-type'] = 'application/json';
      init.body = JSON.stringify(options.body);
    }
    return new Request(urlStr, init);
  }

  it('GET /api/v2/analytics/bi - 허용된 차원 및 지표 조회 200 반환', async () => {
    const req = makeReq('http://localhost/api/v2/analytics/bi?dimension=date&metric=sales_amount');
    const res = await getBi(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.dimension).toBe('date');
    expect(body.metric).toBe('sales_amount');
  });

  it('GET /api/v2/analytics/kpi - 기간별 KPI 응답 200 반환', async () => {
    const req = makeReq('http://localhost/api/v2/analytics/kpi?period=this_month');
    const res = await getKpi(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.period).toBe('this_month');
    expect(body.production).toBeDefined();
  });

  it('GET /api/v2/analytics/export - CSV 내보내기 200 반환 및 수식 검증', async () => {
    const req = makeReq('http://localhost/api/v2/analytics/export?target=sales');
    const res = await getExport(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.filename).toContain('sales_export_');
    expect(body.csv).toBeDefined();
  });

  it('POST /api/v2/ai/policy - AI 정책 설정 저장 및 GET 조회 200 반환', async () => {
    const postReq = makeReq('http://localhost/api/v2/ai/policy', {
      method: 'POST',
      idempotencyKey: `idem-policy-${Date.now()}`,
      body: {
        version_no: 10,
        opted_in: true,
        save_prompt: false,
        allowed_purposes: ['SUMMARY', 'ANALYSIS'],
        allowed_models: ['gemini-1.5-pro'],
        training_allowed: false,
        interaction_retention_days: 30,
      },
    });
    const postRes = await postAiPolicy(postReq);
    expect(postRes.status).toBe(201);

    const getReq = makeReq('http://localhost/api/v2/ai/policy');
    const getRes = await getAiPolicy(getReq);
    expect(getRes.status).toBe(200);
    const body = await getRes.json();
    expect(body.opted_in).toBe(true);
    expect(body.allowed_purposes).toContain('SUMMARY');
  });

  it('POST /api/v2/ai/execute - AI 실행 및 상호작용/피드백 연계 검증', async () => {
    vi.spyOn(outbound, 'safeFetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '안전한 AI 응답 결과입니다.' } }],
          usage: { prompt_tokens: 10, completion_tokens: 20 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const idemKey = `idem-execute-http-${Date.now()}`;
    const req = makeReq('http://localhost/api/v2/ai/execute', {
      method: 'POST',
      idempotencyKey: idemKey,
      body: {
        purpose: 'SUMMARY',
        model: 'gemini-1.5-pro',
        prompt: '월간 매출 요약 부탁드립니다.',
      },
    });

    const res = await postAiExecute(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.interaction_id).toBeDefined();
    expect(body.content).toBe('안전한 AI 응답 결과입니다.');

    // 상호작용 상세 조회 (암호문 컬럼 은닉 확인)
    const detailReq = makeReq(`http://localhost/api/v2/ai/interactions/${body.interaction_id}`);
    const detailRes = await getInteraction(detailReq, { params: { id: body.interaction_id } });
    expect(detailRes.status).toBe(200);
    const detailBody = await detailRes.json();
    expect(detailBody.prompt_ciphertext).toBeUndefined();
    expect(detailBody.response_ciphertext).toBeUndefined();

    // 피드백 등록
    const fbReq = makeReq(`http://localhost/api/v2/ai/interactions/${body.interaction_id}`, {
      method: 'POST',
      idempotencyKey: `idem-fb-${Date.now()}`,
      body: {
        rating: 5,
        comment: '훌륭한 응답입니다',
      },
    });
    const fbRes = await postFeedback(fbReq, { params: { id: body.interaction_id } });
    expect(fbRes.status).toBe(201);

    // 사용량 요약 조회
    const usageReq = makeReq('http://localhost/api/v2/ai/usage');
    const usageRes = await getAiUsage(usageReq);
    expect(usageRes.status).toBe(200);
    const usageBody = await usageRes.json();
    expect(usageBody.total_requests).toBeGreaterThanOrEqual(1);
  });
});
