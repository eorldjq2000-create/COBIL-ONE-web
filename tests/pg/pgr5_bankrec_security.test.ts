import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { randomUUID } from 'node:crypto';
import { POST as run } from '../../src/app/api/v2/engines/bankrec/run/route';
import { POST as match } from '../../src/app/api/v2/engines/bankrec/[id]/match/route';
import { POST as unmatch } from '../../src/app/api/v2/engines/bankrec/[id]/unmatch/route';
import { createBankrecEnv, closeBankrecEnv, period, request, reconciliationCount,
  type BankrecEnv } from './fixtures/pgr5_bankrec_env';
import { seedPair } from './fixtures/pgr5_bankrec_seed';

describe('PGR5 BRC 마감·지점 격리·원자성·DB 방어', () => {
  let env: BankrecEnv;
  beforeAll(async () => { env = await createBankrecEnv(); });
  afterAll(async () => { await closeBankrecEnv(env); });

  it('회계기간 마감과 월 마감 뒤 실행·해제는 409, 쓰기 0', async () => {
    const pair = await seedPair(env);
    expect((await request(env, run, '/run', period(pair.accountId))).status).toBe(201);
    const before = await reconciliationCount(env);
    await env.admin.query(`UPDATE app.accounting_period SET status='CLOSED' WHERE company_id=$1`, [env.seed.companyAId]);
    try {
      expect((await request(env, run, '/run', period(pair.accountId))).status).toBe(409);
      expect((await request(env, unmatch, `/${pair.txId}/unmatch`, { reason: 'closed' }, { id: pair.txId })).status).toBe(409);
      expect(await reconciliationCount(env)).toBe(before);
    } finally {
      await env.admin.query(`UPDATE app.accounting_period SET status='OPEN' WHERE company_id=$1`, [env.seed.companyAId]);
    }
    const lockId = randomUUID();
    await env.admin.query(`INSERT INTO app.module_closing_lock (id,company_id,module_type,lock_year_month)
      VALUES ($1,$2,'ACCOUNTING','2026-10-01')`, [lockId, env.seed.companyAId]);
    try {
      expect((await request(env, run, '/run', period(pair.accountId))).status).toBe(409);
      expect((await request(env, unmatch, `/${pair.txId}/unmatch`, { reason: 'closed' }, { id: pair.txId })).status).toBe(409);
      expect(await reconciliationCount(env)).toBe(before);
    } finally {
      await env.admin.query('UPDATE app.module_closing_lock SET is_locked=false WHERE id=$1', [lockId]);
    }
  });

  it('같은 회사라도 요청 지점 밖 계좌와 분개선을 섞지 않는다', async () => {
    const branchId = randomUUID();
    await env.admin.query(`INSERT INTO app.branch (id,company_id,code,name) VALUES ($1,$2,$1::uuid::text,'Other branch')`,
      [branchId, env.seed.companyAId]);
    const pair = await seedPair(env, { branch: branchId });
    const count = await reconciliationCount(env);
    expect((await request(env, run, '/run', period(pair.accountId), { branch: env.seed.branchAId })).status).toBe(404);
    const local = await seedPair(env);
    expect((await request(env, match, `/${local.txId}/match`, { journal_line_id: pair.lineId }, { id: local.txId })).status).toBe(409);
    expect(await reconciliationCount(env)).toBe(count);
    await env.admin.query(`UPDATE app.membership SET branch_id=$1 WHERE company_id=$2 AND member_id=$3`,
      [env.seed.branchAId, env.seed.companyAId, env.seed.memberNoPermId]);
    for (const action of ['read', 'approve']) await env.admin.query(`INSERT INTO app.permission_grant
      (company_id,member_id,action,resource_type,scope_type,scope_id,valid_from)
      VALUES ($1,$2,$3,'bank_reconciliation','BRANCH',$4,clock_timestamp()-interval '1 hour')`,
    [env.seed.companyAId, env.seed.memberNoPermId, action, env.seed.branchAId]);
    expect((await request(env, run, '/run', period(local.accountId),
      { token: env.deniedToken, branch: env.seed.branchAId })).status).toBe(201);
    expect((await request(env, run, '/run', period(pair.accountId),
      { token: env.deniedToken, branch: env.seed.branchAId })).status).toBe(404);
  });

  it('두 번째 결과 저장이 실패하면 앞선 결과·거래 상태·감사·멱등 기록도 롤백한다', async () => {
    const first = await seedPair(env, { amount: '101' });
    const second = await seedPair(env, { accountId: first.accountId, amount: '202' });
    const failureId = [first.txId, second.txId].sort()[1];
    await env.admin.query(`CREATE FUNCTION app.pgr5_bankrec_test_failure() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF new.id='${failureId}'::uuid AND new.status='MATCHED' THEN
        RAISE EXCEPTION 'private-bank-test-detail'; END IF; RETURN new; END $$;
      CREATE TRIGGER pgr5_bankrec_test_failure BEFORE UPDATE ON app.bank_transaction
      FOR EACH ROW EXECUTE FUNCTION app.pgr5_bankrec_test_failure()`);
    const count = await reconciliationCount(env), key = randomUUID();
    const auditCount = (await env.admin.query(`SELECT count(*)::int n FROM app.audit_event
      WHERE resource_type='bank_reconciliation'`)).rows[0].n;
    try {
      const result = await request(env, run, '/run', period(first.accountId), { key });
      expect(result.status).toBe(500);
      expect(await result.text()).not.toContain('private-bank-test-detail');
      expect(await reconciliationCount(env)).toBe(count);
      expect((await env.admin.query(`SELECT status FROM app.bank_transaction WHERE id=ANY($1::uuid[])`,
        [[first.txId, second.txId]])).rows.map((row) => row.status)).toEqual(['UNMATCHED', 'UNMATCHED']);
      expect((await env.admin.query(`SELECT count(*)::int n FROM app.outbox_event
        WHERE topic='idempotency' AND dedupe_key=$1`, [key])).rows[0].n).toBe(0);
      expect((await env.admin.query(`SELECT count(*)::int n FROM app.audit_event
        WHERE resource_type='bank_reconciliation'`)).rows[0].n).toBe(auditCount);
    } finally {
      await env.admin.query(`DROP TRIGGER pgr5_bankrec_test_failure ON app.bank_transaction;
        DROP FUNCTION app.pgr5_bankrec_test_failure()`);
    }
  });

  it('컨텍스트 없는 cobil_app은 결과를 볼 수 없고 원문·중복·이력 변조는 DB가 거부한다', async () => {
    const pair = await seedPair(env);
    expect((await request(env, run, '/run', period(pair.accountId))).status).toBe(201);
    const app = new Client({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: env.database });
    await app.connect();
    try {
      expect((await app.query('SELECT * FROM app.bank_reconciliation')).rows).toHaveLength(0);
      await expect(app.query(`INSERT INTO app.bank_reconciliation
        (company_id,bank_transaction_id,journal_line_id,amount_krw,matched_at)
        VALUES ($1,$2,$3,50000,clock_timestamp())`, [env.seed.companyAId, pair.txId, pair.lineId])).rejects.toThrow();
      await app.query('BEGIN');
      await app.query('SELECT app.begin_request($1,$2,$3)', [env.seed.userAId, env.seed.companyAId, env.seed.branchAId]);
      await expect(app.query(`UPDATE app.bank_reconciliation SET amount_krw=1 WHERE bank_transaction_id=$1`, [pair.txId]))
        .rejects.toThrow(/BANKREC_HISTORY_IMMUTABLE/);
      await app.query('ROLLBACK');
    } finally { await app.end(); }
    await expect(env.admin.query(`UPDATE app.bank_transaction SET raw_payload='{}' WHERE id=$1`, [pair.txId]))
      .rejects.toThrow(/BANK_SOURCE_IMMUTABLE/);
  });
});
