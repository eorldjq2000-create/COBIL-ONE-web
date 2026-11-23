import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as getOpening, POST as postOpening } from '../../src/app/api/v2/finance/opening-balance/route';
import { GET as getMode, PUT as putMode } from '../../src/app/api/v2/finance/posting-mode/route';
import { createFinanceEnv, destroyFinanceEnv, request, type FinanceEnv } from './fixtures/w4_f_env';

describe('PGR183 finance opening-balance & posting-mode v2', () => {
  let env: FinanceEnv;
  beforeAll(async () => { env = await createFinanceEnv(); });
  afterAll(async () => { await destroyFinanceEnv(env); });

  it('reads empty opening balance, saves balanced opening, and rejects duplicate', async () => {
    const emptyRes = await getOpening(request(env, 'GET', 'finance/opening-balance'));
    expect(emptyRes.status).toBe(200);
    expect(await emptyRes.json()).toEqual({ exists: false, entry: null });

    const unbalancedRes = await postOpening(request(env, 'POST', 'finance/opening-balance', {
      base_date: '2026-10-31',
      lines: [{ account_code: '101', debit: 500000, credit: 0 }],
    }));
    expect(unbalancedRes.status).toBe(400);
    expect((await unbalancedRes.json()).error.code).toBe('BALANCING_ACK_REQUIRED');

    const saveRes = await postOpening(request(env, 'POST', 'finance/opening-balance', {
      base_date: '2026-10-31',
      lines: [
        { account_code: '101', account_name: '현금', debit: 1000000, credit: 0, memo: '기초현금' },
        { account_code: '331', account_name: '자본금', debit: 0, credit: 1000000 },
      ],
    }));
    expect(saveRes.status).toBe(201);
    const savedBody = await saveRes.json();
    expect(savedBody.exists).toBe(true);
    expect(savedBody.entry).toMatchObject({
      date: '2026-10-31',
      total_amount: 1000000,
      description: '기초잔액 이관',
    });

    const readRes = await getOpening(request(env, 'GET', 'finance/opening-balance'));
    expect(readRes.status).toBe(200);
    const readBody = await readRes.json();
    expect(readBody.exists).toBe(true);
    expect(readBody.entry.id).toBe(savedBody.entry.id);
    expect(readBody.entry.lines).toHaveLength(2);

    const dupRes = await postOpening(request(env, 'POST', 'finance/opening-balance', {
      base_date: '2026-10-31',
      lines: [
        { account_code: '101', debit: 100000, credit: 0 },
        { account_code: '331', debit: 0, credit: 100000 },
      ],
    }));
    expect(dupRes.status).toBe(409);
    expect((await dupRes.json()).error.code).toBe('OPENING_EXISTS');
  });

  it('reads default posting mode, updates mode, and reads updated mode', async () => {
    const defRes = await getMode(request(env, 'GET', 'finance/posting-mode'));
    expect(defRes.status).toBe(200);
    expect(await defRes.json()).toEqual({ mode: 'IMPORTANT_ONLY' });

    const putRes = await putMode(request(env, 'PUT', 'finance/posting-mode', { mode: 'ALL' }));
    expect(putRes.status).toBe(200);
    expect(await putRes.json()).toEqual({ mode: 'ALL' });

    const nextRes = await getMode(request(env, 'GET', 'finance/posting-mode'));
    expect(nextRes.status).toBe(200);
    expect(await nextRes.json()).toEqual({ mode: 'ALL' });
  });

  it('enforces permission checks on opening-balance and posting-mode', async () => {
    const g1 = await getOpening(request(env, 'GET', 'finance/opening-balance', undefined, undefined, env.tokenNoPerm));
    expect(g1.status).toBe(403);
    const p1 = await putMode(request(env, 'PUT', 'finance/posting-mode', { mode: 'IMMEDIATE' }, undefined, env.tokenNoPerm));
    expect(p1.status).toBe(403);
  });
});
