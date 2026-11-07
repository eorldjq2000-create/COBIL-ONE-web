import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { POST as run } from '../../src/app/api/v2/engines/bankrec/run/route';
import { POST as match } from '../../src/app/api/v2/engines/bankrec/[id]/match/route';
import { POST as unmatch } from '../../src/app/api/v2/engines/bankrec/[id]/unmatch/route';
import { POST as confirm } from '../../src/app/api/v2/engines/bankrec/[id]/confirm/route';
import { GET as candidates } from '../../src/app/api/v2/engines/bankrec/[id]/candidates/route';
import { createBankrecEnv, closeBankrecEnv, period, request, reconciliationCount,
  type BankrecEnv } from './fixtures/pgr5_bankrec_env';
import { seedPair } from './fixtures/pgr5_bankrec_seed';

describe('PGR5 BRC 수동 연결·확정·해제·미결항목', () => {
  let env: BankrecEnv;
  beforeAll(async () => { env = await createBankrecEnv(); });
  afterAll(async () => { await closeBankrecEnv(env); });

  it('복수 후보는 자동 선택하지 않으며 수동 선택과 해제 후 원행을 보존한다', async () => {
    const pair = await seedPair(env);
    await seedPair(env, { accountId: pair.accountId, noTransaction: true });
    expect(await (await request(env, run, '/run', period(pair.accountId))).json()).toMatchObject({ written: 0 });
    const found = await request(env, candidates, `/${pair.txId}/candidates`, undefined, { id: pair.txId });
    expect(found.status).toBe(200);
    expect((await found.json()).candidates).toHaveLength(2);
    const key = randomUUID();
    const linked = await request(env, match, `/${pair.txId}/match`, { journal_line_id: pair.lineId }, { id: pair.txId, key });
    expect(linked.status).toBe(201);
    const replay = await request(env, match, `/${pair.txId}/match`, { journal_line_id: pair.lineId }, { id: pair.txId, key });
    expect(await replay.json()).toEqual(await linked.json());
    expect((await request(env, match, `/${pair.txId}/match`, { journal_line_id: pair.lineId }, { id: pair.txId })).status).toBe(409);
    expect((await request(env, unmatch, `/${pair.txId}/unmatch`, { reason: '   ' }, { id: pair.txId })).status).toBe(400);
    const unmatchKey = randomUUID();
    expect((await request(env, unmatch, `/${pair.txId}/unmatch`, { reason: 'wrong link' }, { id: pair.txId, key: unmatchKey })).status).toBe(201);
    expect((await request(env, unmatch, `/${pair.txId}/unmatch`, { reason: 'wrong link' }, { id: pair.txId, key: unmatchKey })).status).toBe(201);
    const history = (await env.admin.query('SELECT * FROM app.bank_reconciliation WHERE bank_transaction_id=$1', [pair.txId])).rows;
    expect(history).toHaveLength(1);
    expect(history[0]).toMatchObject({ match_method: 'MANUAL', reversal_reason: 'wrong link', reversed_by: env.seed.memberAId });
    expect(history[0].reversed_at).toBeInstanceOf(Date);
    expect((await request(env, match, `/${pair.txId}/match`, { journal_line_id: pair.lineId }, { id: pair.txId })).status).toBe(201);
    expect((await env.admin.query('SELECT count(*)::int n FROM app.bank_reconciliation WHERE bank_transaction_id=$1', [pair.txId])).rows[0].n).toBe(2);
  });

  it('확정 뒤 run·재연결은 409이고 명시적 해제는 확정 시각과 이력을 보존한다', async () => {
    const pair = await seedPair(env);
    expect((await request(env, run, '/run', period(pair.accountId))).status).toBe(201);
    expect((await request(env, confirm, `/${pair.txId}/confirm`, {}, { id: pair.txId })).status).toBe(201);
    const before = await reconciliationCount(env);
    expect((await request(env, run, '/run', period(pair.accountId))).status).toBe(409);
    expect((await request(env, match, `/${pair.txId}/match`, { journal_line_id: pair.lineId }, { id: pair.txId })).status).toBe(409);
    expect(await reconciliationCount(env)).toBe(before);
    expect((await request(env, unmatch, `/${pair.txId}/unmatch`, { reason: 'explicit cancellation' }, { id: pair.txId })).status).toBe(201);
    const row = (await env.admin.query('SELECT confirmed_at,reversed_at FROM app.bank_reconciliation WHERE bank_transaction_id=$1', [pair.txId])).rows[0];
    expect(row.confirmed_at).toBeInstanceOf(Date);
    expect(row.reversed_at).toBeInstanceOf(Date);
  });

  it('미결항목은 POSTED 원천과 잔액으로 연결하고 원래 금액과 상태를 바꾸지 않는다', async () => {
    const pair = await seedPair(env, { openItem: true });
    const response = await request(env, run, '/run', period(pair.accountId));
    expect(response.status).toBe(201);
    expect((await response.json()).reconciliations[0]).toMatchObject({ open_item_id: pair.openItemId, amount_krw: '50000' });
    expect((await env.admin.query('SELECT original_amount_krw,status FROM app.open_item WHERE id=$1', [pair.openItemId])).rows[0])
      .toEqual({ original_amount_krw: '50000', status: 'OPEN' });
  });

  it('부분 반제의 남은 금액과 취소 반제를 계산한다', async () => {
    const pair = await seedPair(env, { openItem: true, amount: '50000', noTransaction: true });
    const counterpart = await seedPair(env, { openItem: true, amount: '-50000', noTransaction: true });
    const allocationId = randomUUID();
    await env.admin.query(`INSERT INTO app.open_item_allocation
      (company_id,branch_id,debit_open_item_id,credit_open_item_id,amount_krw,allocated_on,idempotency_key,id)
      VALUES ($1,$2,$3,$4,10000,'2026-10-01',$5,$6)`,
    [env.seed.companyAId, env.seed.branchAId, pair.openItemId, counterpart.openItemId, randomUUID(), allocationId]);
    const tx = await seedPair(env, { accountId: pair.accountId, amount: '40000', noCandidate: true });
    expect((await request(env, run, '/run', period(pair.accountId))).status).toBe(201);
    expect((await env.admin.query('SELECT amount_krw,open_item_id FROM app.bank_reconciliation WHERE bank_transaction_id=$1', [tx.txId])).rows[0])
      .toEqual({ amount_krw: '40000', open_item_id: pair.openItemId });
    expect((await request(env, unmatch, `/${tx.txId}/unmatch`, { reason: 'allocation reversed' }, { id: tx.txId })).status).toBe(201);
    await env.admin.query(`INSERT INTO app.open_item_allocation
      (company_id,branch_id,debit_open_item_id,credit_open_item_id,amount_krw,allocated_on,idempotency_key,reversal_of_id)
      VALUES ($1,$2,$3,$4,10000,'2026-10-01',$5,$6)`,
    [env.seed.companyAId, env.seed.branchAId, pair.openItemId, counterpart.openItemId, randomUUID(), allocationId]);
    const restored = await seedPair(env, { accountId: pair.accountId, amount: '50000', noCandidate: true });
    expect(await (await request(env, run, '/run', period(pair.accountId))).json()).toMatchObject({ written: 1 });
    expect((await env.admin.query('SELECT amount_krw FROM app.bank_reconciliation WHERE bank_transaction_id=$1', [restored.txId])).rows[0])
      .toEqual({ amount_krw: '50000' });
  });

  it('DRAFT·금액 불일치·다른 계좌는 연결되지 않는다', async () => {
    const draft = await seedPair(env, { draft: true });
    expect(await (await request(env, run, '/run', period(draft.accountId))).json()).toMatchObject({ written: 0 });
    expect((await request(env, match, `/${draft.txId}/match`, { journal_line_id: draft.lineId }, { id: draft.txId })).status).toBe(409);
    const other = await seedPair(env, { amount: '30000' });
    expect((await request(env, match, `/${draft.txId}/match`, { journal_line_id: other.lineId }, { id: draft.txId })).status).toBe(409);
    expect((await request(env, candidates, '/bad/candidates', undefined, { id: 'bad' })).status).toBe(400);
  });
});
