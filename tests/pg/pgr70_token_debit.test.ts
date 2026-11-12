import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { seedLot } from './fixtures/pgr70_token_fixture';
import { lockAndAssertFeatureTokens, debitFeatureTokens } from '@/server/ai/w4/tokens';
import { fetchBillingRights } from '@/server/billing/rights';

describe('PGR70 Token Debit & Balance (tests/pg/pgr70_token_debit.test.ts)', () => {
  let env: TestEnv; let client: Client;
  let lotLA: { paymentId: string; lotId: string };
  let lotLB: { paymentId: string; lotId: string };

  beforeAll(async () => {
    env = await initTestDb('pgr70_d');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    lotLA = await seedLot(client, env.seed.companyAId, { qty: 100, expiresIn: '40 days' });
    lotLB = await seedLot(client, env.seed.companyAId, { qty: 100, expiresIn: '10 days' });
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  const avail = async (c: string): Promise<string> => {
    const res = await client.query('SELECT app.token_available($1)::text AS v', [c]);
    return res.rows[0].v;
  };

  const debit = async (c: string, cost: number, key: string, m?: string) => {
    const memberId = m ?? (c === env.seed.companyAId ? env.seed.memberAId : env.seed.memberBId);
    return debitFeatureTokens(client as any, {
      companyId: c, memberId, eventType: 'AI_USAGE',
      sourceType: 'test', sourceId: crypto.randomUUID(), idempotencyKey: key, cost,
    });
  };

  it('D1: 만료 임박 LB(10일)부터 10개 우선 차감 검증', async () => {
    const lockedCost = await lockAndAssertFeatureTokens(client as any, env.seed.companyAId, 'ai_execute');
    expect(lockedCost).toBe(10);
    await debit(env.seed.companyAId, 10, 'k1');

    const rowLB = (await client.query('SELECT remaining_qty FROM app.token_lot WHERE id = $1', [lotLB.lotId])).rows[0];
    expect(rowLB.remaining_qty).toBe('90');
    const rowLA = (await client.query('SELECT remaining_qty FROM app.token_lot WHERE id = $1', [lotLA.lotId])).rows[0];
    expect(rowLA.remaining_qty).toBe('100');
    expect(await avail(env.seed.companyAId)).toBe('190');
  });

  it('D2: 95개 차감 시 LB 소진(EXHAUSTED) 및 LA(40일)에서 5개 차감 검증', async () => {
    await debit(env.seed.companyAId, 95, 'k2');

    const rowLB = (await client.query('SELECT remaining_qty, status FROM app.token_lot WHERE id = $1', [lotLB.lotId])).rows[0];
    expect(rowLB.remaining_qty).toBe('0');
    expect(rowLB.status).toBe('EXHAUSTED');

    const rowLA = (await client.query('SELECT remaining_qty FROM app.token_lot WHERE id = $1', [lotLA.lotId])).rows[0];
    expect(rowLA.remaining_qty).toBe('95');
    expect(await avail(env.seed.companyAId)).toBe('95');
  });

  it('D3: 동일 멱등키 재차감 시 묶음 및 잔액 불변 검증', async () => {
    await debit(env.seed.companyAId, 95, 'k2');

    const ledCount = Number((await client.query("SELECT count(*)::int AS cnt FROM app.token_ledger WHERE idempotency_key = 'k2'")).rows[0].cnt);
    expect(ledCount).toBe(1);

    const rowLA = (await client.query('SELECT remaining_qty FROM app.token_lot WHERE id = $1', [lotLA.lotId])).rows[0];
    expect(rowLA.remaining_qty).toBe('95');
    expect(await avail(env.seed.companyAId)).toBe('95');
  });

  it('D4: 만료된 묶음 LC(-1h)는 잔액 제외 및 차감 건너뜀 검증', async () => {
    const lotLC = await seedLot(client, env.seed.companyAId, { qty: 50, expiresIn: '-1 hour' });
    expect(await avail(env.seed.companyAId)).toBe('95');

    await debit(env.seed.companyAId, 10, 'k3');

    const rowLC = (await client.query('SELECT remaining_qty FROM app.token_lot WHERE id = $1', [lotLC.lotId])).rows[0];
    expect(rowLC.remaining_qty).toBe('50');

    const rowLA = (await client.query('SELECT remaining_qty FROM app.token_lot WHERE id = $1', [lotLA.lotId])).rows[0];
    expect(rowLA.remaining_qty).toBe('85');
    expect(await avail(env.seed.companyAId)).toBe('85');
  });

  it('D5: 만료분만 있는 회사 B는 402 INSUFFICIENT_TOKENS 거절 검증', async () => {
    await seedLot(client, env.seed.companyBId, { qty: 20, expiresIn: '-1 hour' });
    await expect(lockAndAssertFeatureTokens(client as any, env.seed.companyBId, 'ai_execute')).rejects.toMatchObject({
      status: 402, code: 'INSUFFICIENT_TOKENS',
    });
  });

  it('D6: 묶음 외 잔액(수동 조정) 차감 시 묶음 유지 검증', async () => {
    await client.query(
      `INSERT INTO app.token_ledger (company_id, event_type, amount, source_type, source_id, idempotency_key)
       VALUES ($1, 'ADJUST', 30, 'manual', gen_random_uuid(), 'pgr70:manual')`,
      [env.seed.companyBId]
    );
    expect(await avail(env.seed.companyBId)).toBe('30');

    await debit(env.seed.companyBId, 10, 'kb1');
    expect(await avail(env.seed.companyBId)).toBe('20');

    const lotB = (await client.query("SELECT remaining_qty, status FROM app.token_lot WHERE company_id = $1 AND status = 'ACTIVE'", [env.seed.companyBId])).rows[0];
    expect(lotB.remaining_qty).toBe('20');
    expect(lotB.status).toBe('ACTIVE');
  });

  it('D7: fetchBillingRights 의 aiTokenBalance 가 token_available 과 일치', async () => {
    const rights = await fetchBillingRights(client as any, env.seed.companyAId, env.seed.memberAId);
    expect(rights.aiTokenBalance).toBe(85);
  });

  it('D8: 활성 유효 묶음 합계는 항상 가용 잔액 이하', async () => {
    for (const c of [env.seed.companyAId, env.seed.companyBId]) {
      const lotSumRes = await client.query(
        "SELECT coalesce(sum(remaining_qty),0)::bigint AS s FROM app.token_lot WHERE company_id=$1 AND status='ACTIVE' AND expires_at > clock_timestamp()",
        [c]
      );
      const lotSum = BigInt(lotSumRes.rows[0].s);
      const av = BigInt(await avail(c));
      expect(lotSum <= av).toBe(true);
    }
  });
});
