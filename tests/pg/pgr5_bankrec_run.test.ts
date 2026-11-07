import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { POST as run } from '../../src/app/api/v2/engines/bankrec/run/route';
import { GET as list } from '../../src/app/api/v2/engines/bankrec/route';
import { createBankrecEnv, closeBankrecEnv, period, request, reconciliationCount,
  type BankrecEnv } from './fixtures/pgr5_bankrec_env';
import { seedPair, seedBankAccount } from './fixtures/pgr5_bankrec_seed';

describe('PGR5 BRC 실제 Postgres 실행·멱등·권한', () => {
  let env: BankrecEnv;
  beforeAll(async () => { env = await createBankrecEnv(); });
  afterAll(async () => { await closeBankrecEnv(env); });

  it('옛 parity 입금 50000·출금 30000·1원, ±3일을 실제 결과 행으로 저장한다', async () => {
    for (const [amount, postingDate] of [['50000', '2026-10-01'], ['-30000', '2026-10-04'], ['1', '2026-09-28']]) {
      const pair = await seedPair(env, { amount, postingDate });
      const response = await request(env, run, '/run', period(pair.accountId));
      expect(response.status).toBe(201);
      expect(await response.json()).toMatchObject({ written: 1, matched: 1, unmatched: 0,
        total_amount_krw: amount.startsWith('-') ? amount.slice(1) : amount });
      const row = (await env.admin.query('SELECT * FROM app.bank_reconciliation WHERE bank_transaction_id=$1', [pair.txId])).rows[0];
      expect(row).toMatchObject({ journal_line_id: pair.lineId, match_method: 'AUTO', reversed_at: null,
        amount_krw: amount.startsWith('-') ? amount.slice(1) : amount });
      expect((await env.admin.query('SELECT status FROM app.bank_transaction WHERE id=$1', [pair.txId])).rows[0].status).toBe('MATCHED');
      const replay = await request(env, run, '/run', period(pair.accountId));
      expect(replay.status).toBe(201);
      expect(await replay.json()).toMatchObject({ written: 0 });
    }
  });

  it('같은 멱등키 재요청은 같은 결과 1벌만 반환한다', async () => {
    const pair = await seedPair(env), key = randomUUID();
    const first = await request(env, run, '/run', period(pair.accountId), { key });
    const replay = await request(env, run, '/run', period(pair.accountId), { key });
    expect(first.status).toBe(201);
    expect(replay.status).toBe(201);
    expect(await replay.json()).toEqual(await first.json());
    expect((await env.admin.query('SELECT count(*)::int n FROM app.bank_reconciliation WHERE bank_transaction_id=$1', [pair.txId])).rows[0].n).toBe(1);
  });

  it('권한 없는 멤버 403과 멱등키 누락 400은 쓰기 0', async () => {
    const pair = await seedPair(env), count = await reconciliationCount(env);
    expect((await request(env, run, '/run', period(pair.accountId), { token: env.deniedToken })).status).toBe(403);
    expect((await request(env, run, '/run', period(pair.accountId), { noKey: true })).status).toBe(400);
    expect(await reconciliationCount(env)).toBe(count);
  });

  it('다른 회사 계좌는 읽거나 실행할 수 없다', async () => {
    const account = await seedBankAccount(env, null, env.seed.companyBId);
    const count = await reconciliationCount(env);
    expect((await request(env, run, '/run', period(account))).status).toBe(404);
    const response = await request(env, list, `?${new URLSearchParams(period(account))}`);
    expect(response.status).toBe(404);
    expect(await reconciliationCount(env)).toBe(count);
  });

  it('병렬 run 두 건도 한 벌만 기록한다', async () => {
    const pair = await seedPair(env);
    const results = await Promise.all([request(env, run, '/run', period(pair.accountId)), request(env, run, '/run', period(pair.accountId))]);
    const bodies = await Promise.all(results.map((response) => response.json()));
    expect(results.map((response) => response.status)).toEqual([201, 201]);
    expect(bodies.reduce((sum, body) => sum + body.written, 0)).toBe(1);
  });

  it('빈 거래·0원·4일 밖·초대형 금액과 KST 기간 끝을 구분한다', async () => {
    const empty = await seedBankAccount(env);
    expect(await (await request(env, run, '/run', period(empty))).json()).toMatchObject({ written: 0, unmatched: 0 });
    const zero = await seedPair(env, { amount: '0', noCandidate: true });
    expect(await (await request(env, run, '/run', period(zero.accountId))).json()).toMatchObject({ written: 0, unmatched: 1 });
    const outside = await seedPair(env, { postingDate: '2026-10-05' });
    expect(await (await request(env, run, '/run', period(outside.accountId))).json()).toMatchObject({ written: 0 });
    const max = await seedPair(env, { amount: '9223372036854775807' });
    expect(await (await request(env, run, '/run', period(max.accountId))).json()).toMatchObject({ written: 1, total_amount_krw: '9223372036854775807' });
    const min = await seedPair(env, { amount: '-9223372036854775808', noCandidate: true });
    const count = await reconciliationCount(env);
    expect((await request(env, run, '/run', period(min.accountId))).status).toBe(409);
    expect(await reconciliationCount(env)).toBe(count);
    const end = await seedPair(env, { date: '2026-10-31', occurredAt: '2026-10-31T14:59:59.999Z' });
    const excluded = await seedPair(env, { accountId: end.accountId, date: '2026-11-01', amount: '60000', occurredAt: '2026-10-31T15:00:00Z' });
    expect(await (await request(env, run, '/run', period(end.accountId))).json()).toMatchObject({ written: 1 });
    expect((await env.admin.query('SELECT status FROM app.bank_transaction WHERE id=$1', [excluded.txId])).rows[0].status).toBe('UNMATCHED');
  });

  it('형식 오류는 400이고 원문·원본 payload를 응답에 노출하지 않는다', async () => {
    const pair = await seedPair(env);
    for (const body of [{}, null, { ...period(pair.accountId), from_date: '2026-02-30' },
      { ...period(pair.accountId), to_date: '2026-09-01' }, { ...period(pair.accountId), amount: '1.5' }]) {
      expect((await request(env, run, '/run', body)).status).toBe(400);
    }
    await request(env, run, '/run', period(pair.accountId));
    const response = await request(env, list, `?${new URLSearchParams(period(pair.accountId))}`);
    expect(response.status).toBe(200);
    const text = await response.text();
    expect(text).not.toMatch(/must-not-leak|raw_payload|account_ciphertext|Acme/);
    expect(JSON.parse(text).reconciliations).toHaveLength(1);
  });
});
