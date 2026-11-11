import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { Client } from 'pg';
import * as outbound from '@/server/outbound';
import { initKpiEnv, closeKpiEnv, adminConfig, type KpiEnv } from './fixtures/pgr7_kpi_env';
import { executeAi } from '@/server/ai/w4/execute';
import { upsertAiPolicy } from '@/server/ai/w4/policy';
import { HttpError } from '@/server/http/errors';

describe('PGR56 AI Token Debit & Lock Tests', () => {
  let env: KpiEnv;
  let safeFetchSpy: any;

  beforeAll(async () => {
    env = await initKpiEnv();
    await upsertAiPolicy(env.db as any, env.seed.companyAId, {
      version_no: 1, opted_in: true, allowed_purposes: ['SUMMARY'],
      allowed_models: ['gemini-1.5-pro'],
      valid_from: new Date(Date.now() - 1000).toISOString(), valid_to: null,
    });
  });

  afterAll(async () => { await closeKpiEnv(env); });

  beforeEach(() => {
    vi.restoreAllMocks();
    safeFetchSpy = vi.spyOn(outbound, 'safeFetch').mockResolvedValue(
      new Response(JSON.stringify({ text: 'mock response', usage: { input: 10, output: 20 } }), {
        status: 200, headers: { 'Content-Type': 'application/json' },
      })
    );
  });

  async function getBalance(companyId: string): Promise<number> {
    const res = await env.db.query(
      `SELECT COALESCE((SELECT SUM(amount) FROM app.token_ledger WHERE company_id = $1 AND cancelled_at IS NULL), 0)
       - COALESCE((SELECT SUM(amount) FROM app.token_hold WHERE company_id = $1 AND status = 'HELD' AND cancelled_at IS NULL), 0) AS balance`,
      [companyId]
    );
    return Number(res.rows[0]?.balance ?? 0);
  }

  async function setBalance(companyId: string, target: number): Promise<void> {
    const diff = target - await getBalance(companyId);
    if (diff !== 0) {
      await env.db.query(
        `INSERT INTO app.token_ledger (company_id, event_type, amount, source_type, source_id, idempotency_key)
         VALUES ($1, 'GRANT', $2, 'ADMIN', $3, $4)`,
        [companyId, diff, crypto.randomUUID(), `grant-${crypto.randomUUID()}`]
      );
    }
  }

  const countRows = async (sql: string, params: any[]) =>
    Number((await env.db.query(sql, params)).rows[0]?.cnt ?? 0);

  it('T1 성공 차감: 잔액 1000에서 1회 호출 시 10토큰 차감되어 잔액 990', async () => {
    await setBalance(env.seed.companyAId, 1000);
    const res = await executeAi(
      env.db as any, env.seed.companyAId, env.seed.memberAId,
      { purpose: 'SUMMARY', model: 'gemini-1.5-pro', prompt: '정상 프롬프트' }, 'idem-t1'
    );
    expect(res.status).toBe('COMPLETED');
    const ledger = await env.db.query(
      `SELECT * FROM app.token_ledger WHERE company_id = $1 AND event_type = 'AI_USAGE' AND idempotency_key = $2`,
      [env.seed.companyAId, `ai_interaction:${res.interaction_id}`]
    );
    expect(ledger.rows).toHaveLength(1);
    expect(Number(ledger.rows[0].amount)).toBe(-10);
    expect(ledger.rows[0].source_type).toBe('ai_interaction');
    expect(ledger.rows[0].source_id).toBe(res.interaction_id);
    expect(await getBalance(env.seed.companyAId)).toBe(990);
  });

  it('T2 잔액 부족: 잔액 5에서 실행 시 402 INSUFFICIENT_TOKENS 거부 및 부수효과 0', async () => {
    await setBalance(env.seed.companyAId, 5);
    const iSql = 'SELECT count(*)::int AS cnt FROM app.ai_interaction WHERE company_id = $1';
    const lSql = 'SELECT count(*)::int AS cnt FROM app.token_ledger WHERE company_id = $1';
    const bI = await countRows(iSql, [env.seed.companyAId]);
    const bL = await countRows(lSql, [env.seed.companyAId]);

    let err: any;
    try {
      await executeAi(
        env.db as any, env.seed.companyAId, env.seed.memberAId,
        { purpose: 'SUMMARY', model: 'gemini-1.5-pro', prompt: '잔액부족 테스트' }, 'idem-t2'
      );
    } catch (e) { err = e; }

    expect(err).toBeInstanceOf(HttpError);
    expect(err?.status).toBe(402);
    expect(err?.code).toBe('INSUFFICIENT_TOKENS');
    expect(safeFetchSpy).not.toHaveBeenCalled();
    expect(await countRows(iSql, [env.seed.companyAId])).toBe(bI);
    expect(await countRows(lSql, [env.seed.companyAId])).toBe(bL);
  });

  it('T3 게이트웨이 실패: safeFetch 500 시 AI_USAGE 적립 없이 롤백 및 잔액 보존', async () => {
    await setBalance(env.seed.companyAId, 1000);
    safeFetchSpy.mockResolvedValue(new Response('Internal Server Error', { status: 500 }));
    const uSql = "SELECT count(*)::int AS cnt FROM app.token_ledger WHERE company_id = $1 AND event_type = 'AI_USAGE'";
    const bU = await countRows(uSql, [env.seed.companyAId]);

    let err: any;
    try {
      await executeAi(
        env.db as any, env.seed.companyAId, env.seed.memberAId,
        { purpose: 'SUMMARY', model: 'gemini-1.5-pro', prompt: '게이트웨이 에러' }, 'idem-t3'
      );
    } catch (e) { err = e; }

    expect(err).toBeInstanceOf(HttpError);
    expect(err?.code).toBe('AI_GATEWAY_ERROR');
    expect(await countRows(uSql, [env.seed.companyAId])).toBe(bU);
    expect(await getBalance(env.seed.companyAId)).toBe(1000);
  });

  it('T4 동시 실행: 잔액 10에서 2개 트랜잭션 동시 실행 시 1개 성공, 1개 402 거부', async () => {
    await setBalance(env.seed.companyAId, 10);
    const uSql = "SELECT count(*)::int AS cnt FROM app.token_ledger WHERE company_id = $1 AND event_type = 'AI_USAGE'";
    const bU = await countRows(uSql, [env.seed.companyAId]);

    const c1 = new Client({ ...adminConfig, database: env.database });
    const c2 = new Client({ ...adminConfig, database: env.database });
    await c1.connect();
    await c2.connect();

    try {
      const runTx = async (c: Client, key: string) => {
        await c.query('BEGIN');
        try {
          const res = await executeAi(
            c as any, env.seed.companyAId, env.seed.memberAId,
            { purpose: 'SUMMARY', model: 'gemini-1.5-pro', prompt: '동시 실행' }, key
          );
          await c.query('COMMIT');
          return res;
        } catch (e) {
          await c.query('ROLLBACK');
          throw e;
        }
      };

      const results = await Promise.allSettled([runTx(c1, 'idem-t4-1'), runTx(c2, 'idem-t4-2')]);
      const fulfilled = results.filter((r) => r.status === 'fulfilled');
      const rejected = results.filter((r) => r.status === 'rejected');
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);

      const rejReason: any = (rejected[0] as PromiseRejectedResult).reason;
      expect(rejReason?.status).toBe(402);
      expect(rejReason?.code).toBe('INSUFFICIENT_TOKENS');
      expect(await countRows(uSql, [env.seed.companyAId])).toBe(bU + 1);
      expect(await getBalance(env.seed.companyAId)).toBe(0);
    } finally {
      await c1.end();
      await c2.end();
    }
  });

  it('T5 잔액 경계: 정확히 10토큰 남았을 때 1회 성공하고 잔액 0', async () => {
    await setBalance(env.seed.companyAId, 10);
    const res = await executeAi(
      env.db as any, env.seed.companyAId, env.seed.memberAId,
      { purpose: 'SUMMARY', model: 'gemini-1.5-pro', prompt: '잔액 경계 테스트' }, 'idem-t5'
    );
    expect(res.status).toBe('COMPLETED');
    expect(await getBalance(env.seed.companyAId)).toBe(0);
  });
});
