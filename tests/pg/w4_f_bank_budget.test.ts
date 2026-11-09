import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as bankCardsPost, GET as bankCardsGet } from '../../src/app/api/v2/finance/bank-cards/route';
import { POST as expensePost, GET as expenseGet } from '../../src/app/api/v2/finance/expenses/route';
import { POST as budgetPost, GET as budgetGet } from '../../src/app/api/v2/finance/budget-lines/route';
import { createFinanceEnv, destroyFinanceEnv, request, type FinanceEnv } from './fixtures/w4_f_env';

describe('W4 Bank, Card, Expense, and Budget HTTP + PostgreSQL', () => {
  let env: FinanceEnv;
  let fyId: string;

  beforeAll(async () => {
    process.env.FINANCE_ACCOUNT_ENCRYPTION_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
    process.env.FINANCE_ACCOUNT_HMAC_KEY = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';
    env = await createFinanceEnv();

    const fyRes = await env.admin.query(
      `SELECT id FROM app.fiscal_year WHERE company_id=$1 AND status='OPEN' LIMIT 1`,
      [env.seed.companyAId]
    );
    fyId = fyRes.rows[0].id;
  });

  afterAll(async () => {
    await destroyFinanceEnv(env);
  });

  it('registers bank account with AES-GCM encryption and returns masked account', async () => {
    const body = { action: 'REGISTER_ACCOUNT', bank_code: '004', account_number: '123456789012' };
    const res = await bankCardsPost(request(env, 'POST', 'finance/bank-cards', body));
    expect(res.status).toBe(201);
    const data = await res.json();
    expect(data.masked_account).toBe('****9012');
    expect(data.id).toBeTruthy();

    const dbRow = (await env.admin.query(
      `SELECT account_ciphertext, account_hmac, masked_account FROM app.bank_account WHERE id=$1`,
      [data.id]
    )).rows[0];
    expect(dbRow.masked_account).toBe('****9012');
    expect(dbRow.account_ciphertext).toBeTruthy();
    expect(dbRow.account_hmac).toBeTruthy();

    const listRes = await bankCardsGet(request(env, 'GET', 'finance/bank-cards?kind=ACCOUNTS'));
    expect(listRes.status).toBe(200);
    const list = await listRes.json();
    expect(list.items.some((i: any) => i.id === data.id)).toBe(true);
  });

  it('creates manual bank transaction and blocks unimplemented CODEF collection', async () => {
    const accRes = await bankCardsPost(request(env, 'POST', 'finance/bank-cards', {
      action: 'REGISTER_ACCOUNT', bank_code: '088', account_number: '987654321098',
    }));
    const acc = await accRes.json();

    const txRes = await bankCardsPost(request(env, 'POST', 'finance/bank-cards', {
      action: 'MANUAL_BANK',
      bank_account_id: acc.id,
      reference: 'TX-TEST-01',
      occurred_at: '2026-11-09T10:00:00+09:00',
      amount_krw: '500000',
    }));
    expect(txRes.status).toBe(201);
    const tx = await txRes.json();
    expect(tx.amount_krw).toBe('500000');

    const collectRes = await bankCardsPost(request(env, 'POST', 'finance/bank-cards', {
      action: 'COLLECT',
      bank_account_id: acc.id,
      provider: 'CODEF',
    }));
    expect(collectRes.status).toBe(503);
  });

  it('saves, submits and cancels expense claims', async () => {
    const saveRes = await expensePost(request(env, 'POST', 'finance/expenses', {
      action: 'SAVE',
      expense_date: '2026-11-09',
      lines: [{
        account_id: env.accounts.salaryId,
        amount_krw: '50000',
        tax_amount_krw: '0',
      }],
    }));
    expect(saveRes.status).toBe(201);
    const claim = await saveRes.json();
    expect(claim.status).toBe('DRAFT');
    expect(claim.lines).toHaveLength(1);

    const getRes = await expenseGet(request(env, 'GET', `finance/expenses?expense_id=${claim.id}`));
    expect(getRes.status).toBe(200);

    const submitRes = await expensePost(request(env, 'POST', 'finance/expenses', {
      action: 'SUBMIT',
      expense_id: claim.id,
      row_version: claim.row_version,
    }));
    expect(submitRes.status).toBe(201);
    const submitted = await submitRes.json();
    expect(submitted.status).toBe('SUBMITTED');

    const cancelRes = await expensePost(request(env, 'POST', 'finance/expenses', {
      action: 'CANCEL',
      expense_id: submitted.id,
      row_version: submitted.row_version,
      reason: '테스트 취소',
    }));
    expect(cancelRes.status).toBe(201);
    const cancelled = await cancelRes.json();
    expect(cancelled.status).toBe('CANCELLED');
  });

  it('creates budget headers and queries budget lines', async () => {
    const createRes = await budgetPost(request(env, 'POST', 'finance/budget-lines', {
      action: 'CREATE',
      fiscal_year_id: fyId,
      version_no: 'BGT-2026-V1',
      control_mode: 'WARN',
    }));
    expect(createRes.status).toBe(201);
    const budget = await createRes.json();
    expect(budget.id).toBeTruthy();
    expect(budget.status).toBe('DRAFT');

    const getRes = await budgetGet(request(env, 'GET', `finance/budget-lines?budget_id=${budget.id}`));
    expect(getRes.status).toBe(200);
    const data = await getRes.json();
    expect(data.control_mode).toBe('WARN');
    expect(data.lines).toBeDefined();
  });

  it('enforces authentication and authorization', async () => {
    const noAuth = request(env, 'POST', 'finance/bank-cards', {
      action: 'REGISTER_ACCOUNT', bank_code: '004', account_number: '123456789012',
    });
    noAuth.headers.delete('authorization');
    expect((await bankCardsPost(noAuth)).status).toBe(401);

    const noPerm = request(env, 'POST', 'finance/bank-cards', {
      action: 'REGISTER_ACCOUNT', bank_code: '004', account_number: '123456789012',
    }, undefined, env.tokenNoPerm);
    expect((await bankCardsPost(noPerm)).status).toBe(403);
  });
});
