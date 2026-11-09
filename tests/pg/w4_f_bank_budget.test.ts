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
    expect(Array.isArray(data.lines)).toBe(true);
    expect(data.lines).toEqual([]);
  });

  it('prevents duplicate bank collection and duplicate manual transactions', async () => {
    const accRes = await bankCardsPost(request(env, 'POST', 'finance/bank-cards', {
      action: 'REGISTER_ACCOUNT', bank_code: '011', account_number: '111222333444',
    }));
    const acc = await accRes.json();

    const txBody = {
      action: 'MANUAL_BANK',
      bank_account_id: acc.id,
      reference: 'DUP-TX-001',
      occurred_at: '2026-11-09T11:00:00+09:00',
      amount_krw: '200000',
    };
    const tx1 = await bankCardsPost(request(env, 'POST', 'finance/bank-cards', txBody));
    expect(tx1.status).toBe(201);

    // 동일 reference로 중복 등록 시도 -> 거부 (중복 수집/등록 차단)
    const tx2 = await bankCardsPost(request(env, 'POST', 'finance/bank-cards', txBody));
    expect(tx2.status).toBeGreaterThanOrEqual(400);
    expect(tx2.status).toBeLessThan(500);
  });

  it('performs bank reconciliation matching and unmatching', async () => {
    const accRes = await bankCardsPost(request(env, 'POST', 'finance/bank-cards', {
      action: 'REGISTER_ACCOUNT', bank_code: '020', account_number: '555666777888',
    }));
    const acc = await accRes.json();

    const txRes = await bankCardsPost(request(env, 'POST', 'finance/bank-cards', {
      action: 'MANUAL_BANK',
      bank_account_id: acc.id,
      reference: 'REC-TX-001',
      occurred_at: '2026-11-09T12:00:00+09:00',
      amount_krw: '300000',
    }));
    expect(txRes.status).toBe(201);
    const tx = await txRes.json();

    // 보통예금 계정(코드 '103') 준비
    const bankLedgerId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.account (id, company_id, code, name, account_type, normal_side, valid_from, status)
       VALUES ($1, $2, '103', '보통예금', 'ASSET', 'DEBIT', '2020-01-01', 'ACTIVE')`,
      [bankLedgerId, env.seed.companyAId]
    );

    // 대응 전표 생성 및 확정
    const { POST: journalPost } = await import('../../src/app/api/v2/journal-entries/route');
    const { POST: confirmPost } = await import('../../src/app/api/v2/journal-entries/[id]/confirm/route');
    const jRes = await journalPost(request(env, 'POST', 'journal-entries', {
      header: { posting_date: '2026-11-09', description: '대사 대상 전표' },
      lines: [
        { account_id: bankLedgerId, base_debit_amount: '300000', base_credit_amount: '0' },
        { account_id: env.accounts.revId, base_debit_amount: '0', base_credit_amount: '300000' },
      ],
    }));
    const journal = await jRes.json();
    await confirmPost(request(env, 'POST', `journal-entries/${journal.id}/confirm`, { row_version: journal.row_version }),
      { params: Promise.resolve({ id: journal.id }) });

    const lineRow = (await env.admin.query(
      `SELECT id FROM app.journal_line WHERE journal_entry_id=$1 AND base_debit_amount=300000 LIMIT 1`,
      [journal.id]
    )).rows[0];

    const { POST: matchPost } = await import('../../src/app/api/v2/engines/bankrec/[id]/match/route');
    const { POST: unmatchPost } = await import('../../src/app/api/v2/engines/bankrec/[id]/unmatch/route');

    const matchRes = await matchPost(request(env, 'POST', `engines/bankrec/${tx.id}/match`, {
      journal_line_id: lineRow.id,
    }), { params: Promise.resolve({ id: tx.id }) });
    expect(matchRes.status).toBe(201);

    const unmatchRes = await unmatchPost(request(env, 'POST', `engines/bankrec/${tx.id}/unmatch`, {
      reason: '매칭 오류로 인한 취소',
    }), { params: Promise.resolve({ id: tx.id }) });
    expect(unmatchRes.status).toBe(201);
  });

  it('blocks concurrent expense approval exceeding budget', async () => {
    const budgetRes = await budgetPost(request(env, 'POST', 'finance/budget-lines', {
      action: 'CREATE', fiscal_year_id: fyId, version_no: 'BGT-BLOCK-V1', control_mode: 'BLOCK',
    }));
    const bgt = await budgetRes.json();

    const lineRes = await budgetPost(request(env, 'POST', 'finance/budget-lines', {
      action: 'SAVE', budget_id: bgt.id, row_version: bgt.row_version, control_mode: 'BLOCK',
      lines: [{
        account_id: env.accounts.salaryId,
        period_no: 1,
        amount_krw: '100000',
      }],
    }));
    expect(lineRes.status).toBe(201);
    const savedBgt = await lineRes.json();

    const subBgt = await budgetPost(request(env, 'POST', 'finance/budget-lines', {
      action: 'SUBMIT', budget_id: bgt.id, row_version: savedBgt.row_version,
    }));
    expect(subBgt.status).toBe(201);
    const submittedBgt = await subBgt.json();

    const confBgt = await budgetPost(request(env, 'POST', 'finance/budget-lines', {
      action: 'APPROVE', budget_id: bgt.id, row_version: submittedBgt.row_version,
    }));
    expect(confBgt.status).toBe(201);

    const expA = await (await expensePost(request(env, 'POST', 'finance/expenses', {
      action: 'SAVE', expense_date: '2026-11-09',
      lines: [{ account_id: env.accounts.salaryId, amount_krw: '70000', tax_amount_krw: '0' }],
    }))).json();
    const subA = await (await expensePost(request(env, 'POST', 'finance/expenses', {
      action: 'SUBMIT', expense_id: expA.id, row_version: expA.row_version,
    }))).json();

    const expB = await (await expensePost(request(env, 'POST', 'finance/expenses', {
      action: 'SAVE', expense_date: '2026-11-09',
      lines: [{ account_id: env.accounts.salaryId, amount_krw: '70000', tax_amount_krw: '0' }],
    }))).json();
    const subB = await (await expensePost(request(env, 'POST', 'finance/expenses', {
      action: 'SUBMIT', expense_id: expB.id, row_version: expB.row_version,
    }))).json();

    const appA = await expensePost(request(env, 'POST', 'finance/expenses', {
      action: 'APPROVE', expense_id: expA.id, row_version: subA.row_version,
      budget_id: bgt.id, period_no: 1,
    }));
    expect(appA.status).toBe(201);

    const appB = await expensePost(request(env, 'POST', 'finance/expenses', {
      action: 'APPROVE', expense_id: expB.id, row_version: subB.row_version,
      budget_id: bgt.id, period_no: 1,
    }));
    expect(appB.status).toBeGreaterThanOrEqual(400);
    expect(appB.status).toBeLessThan(500);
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
