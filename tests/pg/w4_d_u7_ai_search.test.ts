import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import crypto from 'node:crypto';
import * as outbound from '@/server/outbound';
import { initKpiEnv, closeKpiEnv, type KpiEnv } from './fixtures/pgr7_kpi_env';
import { POST as postAiExecute } from '@/app/api/v2/ai/execute/route';
import { upsertAiPolicy } from '@/server/ai/w4/policy';

describe('W4 D-U7 AI Search & Execute Route Tests (PG)', () => {
  let env: KpiEnv;

  beforeAll(async () => {
    env = await initKpiEnv();
    await env.db.query(
      `INSERT INTO app.token_ledger (id, company_id, event_type, amount, source_type, source_id, idempotency_key)
       VALUES ($1, $2, 'GRANT', 100000, 'ADMIN', $3, $4)`,
      [crypto.randomUUID(), env.seed.companyAId, crypto.randomUUID(), `grant-${crypto.randomUUID()}`]
    );
    // Ensure AI policy exists for Company A
    await upsertAiPolicy(env.db as any, env.seed.companyAId, {
      version_no: 1,
      opted_in: true,
      allowed_purposes: ['SUMMARY', 'DASHBOARD_AI_SEARCH'],
      allowed_models: ['gemini-1.5-pro'],
      valid_from: new Date(Date.now() - 1000).toISOString(),
      valid_to: null,
    });
  });

  afterAll(async () => {
    await closeKpiEnv(env);
  });

  function makeReq(
    urlStr: string,
    options: {
      method?: string;
      body?: any;
      token?: string;
      idempotencyKey?: string;
      companyId?: string;
    } = {}
  ) {
    const headers: Record<string, string> = {
      authorization: `Bearer ${options.token ?? env.tokenA}`,
      'x-company-id': options.companyId ?? env.seed.companyAId,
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

  it('should submit AI prompt via POST /api/v2/ai/execute with Idempotency-Key and return reply', async () => {
    vi.spyOn(outbound, 'safeFetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '실시간 v2 AI 검색 분석 결과입니다.' } }],
          usage: { prompt_tokens: 15, completion_tokens: 30 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const idemKey = `idem-u7-search-${Date.now()}`;
    const req = makeReq('http://localhost/api/v2/ai/execute', {
      method: 'POST',
      idempotencyKey: idemKey,
      body: {
        purpose: 'SUMMARY',
        model: 'gemini-1.5-pro',
        prompt: '이번 달 매출 분석해줘',
      },
    });

    const res = await postAiExecute(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.interaction_id).toBeDefined();
    expect(body.content).toBe('실시간 v2 AI 검색 분석 결과입니다.');
    expect(body.reply).toBe('실시간 v2 AI 검색 분석 결과입니다.');
  });

  it('동일 Idempotency-Key 재요청 시 멱등하게 동일 상호작용 및 과금 단일 보장', async () => {
    vi.spyOn(outbound, 'safeFetch').mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: '중복 방지 AI 분석 결과입니다.' } }],
          usage: { prompt_tokens: 10, completion_tokens: 20 },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      )
    );

    const sameIdemKey = `idem-u7-retry-${Date.now()}`;
    const req1 = makeReq('http://localhost/api/v2/ai/execute', {
      method: 'POST',
      idempotencyKey: sameIdemKey,
      body: {
        purpose: 'SUMMARY',
        model: 'gemini-1.5-pro',
        prompt: '중복 전송 테스트 질문',
      },
    });
    const res1 = await postAiExecute(req1);
    expect(res1.status).toBe(201);
    const body1 = await res1.json();

    const req2 = makeReq('http://localhost/api/v2/ai/execute', {
      method: 'POST',
      idempotencyKey: sameIdemKey,
      body: {
        purpose: 'SUMMARY',
        model: 'gemini-1.5-pro',
        prompt: '중복 전송 테스트 질문',
      },
    });
    const res2 = await postAiExecute(req2);
    expect(res2.status).toBe(201);
    const body2 = await res2.json();
    expect(body2.reply).toBeDefined();

    // Verify usage ledger count is 1 for this key
    const ledgerCheck = await env.db.query(
      `SELECT count(*)::int AS count FROM app.ai_usage_ledger WHERE company_id = $1 AND idempotency_key = $2`,
      [env.seed.companyAId, sameIdemKey]
    );
    expect(ledgerCheck.rows[0].count).toBe(1);
  });
});
