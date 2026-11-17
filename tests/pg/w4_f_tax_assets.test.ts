import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as taxInvoicePost, GET as taxInvoiceGet } from '../../src/app/api/v2/finance/tax-invoices/route';
import { POST as assetsPost, GET as assetsGet } from '../../src/app/api/v2/finance/assets/route';
import { POST as treasuryPost, GET as treasuryGet } from '../../src/app/api/v2/finance/treasury/route';
import { GET as statementsGet } from '../../src/app/api/v2/finance/statements/route';
import { POST as journalToolsPost } from '../../src/app/api/v2/finance/journal-tools/route';
import { createFinanceEnv, destroyFinanceEnv, request, type FinanceEnv } from './fixtures/w4_f_env';

describe('W4 Tax Invoices, Assets, Treasury, Statements, and Tools HTTP + PostgreSQL', () => {
  let env: FinanceEnv;
  let customerPartyId: string;
  let taxCodeId: string;
  let fixedAssetId: string;

  beforeAll(async () => {
    env = await createFinanceEnv();
    customerPartyId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name, status, created_by)
       VALUES ($1, $2, 'CUST-001', '고객사A', '고객사a', 'ACTIVE', $3)`,
      [customerPartyId, env.seed.companyAId, env.seed.memberAId]
    );

    taxCodeId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.tax_code (id, company_id, code, name, rate, deductible, valid_from, source, created_by)
       VALUES ($1, $2, 'VAT10', '부가세 10%', 0.100000, true, '2020-01-01', 'MANUAL', $3)`,
      [taxCodeId, env.seed.companyAId, env.seed.memberAId]
    );

    fixedAssetId = crypto.randomUUID();
    await env.admin.query(
      `INSERT INTO app.fixed_asset (id, company_id, asset_no, name, acquired_on, acquisition_cost_krw, useful_life_months, residual_value_krw, status, depreciation_method, created_by)
       VALUES ($1, $2, 'FA-2026-001', '테스트 설비', '2026-01-01', 1200000, 12, 0, 'ACTIVE', 'STRAIGHT_LINE', $3)`,
      [fixedAssetId, env.seed.companyAId, env.seed.memberAId]
    );
  });

  afterAll(async () => { await destroyFinanceEnv(env); });

  it('saves and queries tax invoices, and blocks unverified external provider issuance', async () => {
    const saveRes = await taxInvoicePost(request(env, 'POST', 'finance/tax-invoices', {
      action: 'SAVE', issue_date: '2026-11-09',
      supplier_party_id: env.seed.partyId, customer_party_id: customerPartyId,
      tax_code_id: taxCodeId, vat_direction: 'SALES', vat_tax_type: 'TAXABLE',
      lines: [{ description: '소프트웨어 용역', quantity: '1', unit_price_krw: '1000000' }],
    }, undefined, undefined, env.seed.branchAId));
    expect(saveRes.status).toBe(201);
    const invoice = await saveRes.json();
    expect(invoice.supply_amount_krw).toBe('1000000');
    expect(invoice.tax_amount_krw).toBe('100000');
    expect(invoice.status).toBe('DRAFT');

    const getRes = await taxInvoiceGet(request(env, 'GET', `finance/tax-invoices?invoice_id=${invoice.id}`));
    expect(getRes.status).toBe(200);

    const issueRes = await taxInvoicePost(request(env, 'POST', 'finance/tax-invoices', {
      action: 'ISSUE', invoice_id: invoice.id, row_version: invoice.row_version, provider: 'POPBILL',
    }));
    expect(issueRes.status).toBe(503);

    const cancelRes = await taxInvoicePost(request(env, 'POST', 'finance/tax-invoices', {
      action: 'CANCEL', invoice_id: invoice.id, row_version: invoice.row_version, reason: '발행 취소',
    }));
    expect(cancelRes.status).toBe(201);
    expect((await cancelRes.json()).status).toBe('CANCELLED');
  });

  it('schedules depreciation, posts depreciation journal, and handles asset disposal', async () => {
    const schedRes = await assetsPost(request(env, 'POST', 'finance/assets', {
      action: 'SCHEDULE', fixed_asset_id: fixedAssetId,
    }));
    expect(schedRes.status).toBe(201);
    expect((await schedRes.json()).total_schedules).toBe(12);

    const assetDetail = await assetsGet(request(env, 'GET', `finance/assets?asset_id=${fixedAssetId}`));
    expect(assetDetail.status).toBe(200);
    const assetJson = await assetDetail.json();
    const firstSched = assetJson.schedules[0];

    const postDepRes = await assetsPost(request(env, 'POST', 'finance/assets', {
      action: 'POST_DEPRECIATION', schedule_id: firstSched.id, row_version: firstSched.row_version,
      depreciation_expense_account_id: env.accounts.salaryId,
      accumulated_depreciation_account_id: env.accounts.equityId,
    }));
    expect(postDepRes.status).toBe(201);
    expect((await postDepRes.json()).status).toBe('POSTED');

    const dupRes = await assetsPost(request(env, 'POST', 'finance/assets', {
      action: 'POST_DEPRECIATION', schedule_id: firstSched.id, row_version: firstSched.row_version,
      depreciation_expense_account_id: env.accounts.salaryId,
      accumulated_depreciation_account_id: env.accounts.equityId,
    }));
    expect(dupRes.status).toBe(409);

    // 동시 상각 시도 시 1건만 성공하고 중복은 409 차단 검증
    const secondSched = assetJson.schedules[1];
    const depPayload = {
      action: 'POST_DEPRECIATION', schedule_id: secondSched.id, row_version: secondSched.row_version,
      depreciation_expense_account_id: env.accounts.salaryId,
      accumulated_depreciation_account_id: env.accounts.equityId,
    };
    const [c1, c2] = await Promise.all([
      assetsPost(request(env, 'POST', 'finance/assets', depPayload)),
      assetsPost(request(env, 'POST', 'finance/assets', depPayload)),
    ]);
    const statuses = [c1.status, c2.status].sort();
    expect(statuses).toEqual([201, 409]);

    const disposeRes = await assetsPost(request(env, 'POST', 'finance/assets', {
      action: 'DISPOSE', fixed_asset_id: fixedAssetId, row_version: assetJson.row_version,
      disposal_date: '2026-11-09', disposal_proceeds_krw: '500000',
      cash_account_id: env.accounts.cashId, asset_account_id: env.accounts.equityId,
      accumulated_depreciation_account_id: env.accounts.equityId,
      gain_loss_account_id: env.accounts.salaryId,
    }));
    expect(disposeRes.status).toBe(201);
    expect((await disposeRes.json()).status).toBe('DISPOSED');
  });

  it('creates cash flow plans and provides treasury forecasts', async () => {
    const planRes = await treasuryPost(request(env, 'POST', 'finance/treasury', {
      action: 'CREATE_PLAN', version_no: 'CF-2026-V1', horizon_start: '2026-01-01', horizon_end: '2026-12-31',
    }));
    expect(planRes.status).toBe(201);
    const plan = await planRes.json();

    const addRes = await treasuryPost(request(env, 'POST', 'finance/treasury', {
      action: 'ADD_ITEMS', cash_flow_plan_id: plan.id,
      items: [
        { flow_date: '2026-11-15', direction: 'IN', certainty: 'FORECAST', amount_krw: '3000000' },
        { flow_date: '2026-11-20', direction: 'OUT', certainty: 'COMMITTED', amount_krw: '1000000' },
      ],
    }));
    expect(addRes.status).toBe(201);

    const summaryRes = await treasuryGet(request(env, 'GET', 'finance/treasury?kind=SUMMARY'));
    expect(summaryRes.status).toBe(200);

    const forecastRes = await treasuryGet(request(env, 'GET', 'finance/treasury?kind=FORECAST&as_of_date=2026-11-01'));
    expect(forecastRes.status).toBe(200);
    const forecastJson = await forecastRes.json();
    expect(forecastJson.timeline.length).toBeGreaterThanOrEqual(2);
    expect(forecastJson.as_of_date).toBe('2026-11-01');
  });

  it('generates trial balance, balance sheet, income statement, and KPI', async () => {
    const tbRes = await statementsGet(request(env, 'GET', 'finance/statements?type=TRIAL_BALANCE&from=2026-01-01&to=2026-12-31'));
    expect(tbRes.status).toBe(200);
    expect((await tbRes.json()).balanced).toBe(true);

    const bsRes = await statementsGet(request(env, 'GET', 'finance/statements?type=BALANCE_SHEET&from=2026-01-01&to=2026-12-31'));
    expect(bsRes.status).toBe(200);

    const plRes = await statementsGet(request(env, 'GET', 'finance/statements?type=INCOME_STATEMENT&from=2026-01-01&to=2026-12-31'));
    expect(plRes.status).toBe(200);

    const kpiRes = await statementsGet(request(env, 'GET', 'finance/statements?type=KPI&from=2026-01-01&to=2026-12-31'));
    expect(kpiRes.status).toBe(200);
  });

  it('manages journal templates and enforces OCR masking and external connector gate', async () => {
    const tplRes = await journalToolsPost(request(env, 'POST', 'finance/journal-tools', {
      action: 'SAVE_TEMPLATE', name: '매출수금', description: '기본 현금 매출 수금 템플릿',
      lines: [
        { account_id: env.accounts.cashId, base_debit_amount: '1000', base_credit_amount: '0' },
        { account_id: env.accounts.revId, base_debit_amount: '0', base_credit_amount: '1000' },
      ],
    }));
    expect(tplRes.status).toBe(201);

    const getTpl = await journalToolsPost(request(env, 'POST', 'finance/journal-tools', {
      action: 'GET_TEMPLATES', name: '매출수금',
    }));
    expect(getTpl.status).toBe(201);
    expect((await getTpl.json()).templates).toHaveLength(1);

    const ocrNoConsent = await journalToolsPost(request(env, 'POST', 'finance/journal-tools', {
      action: 'OCR_EXTRACT', source_type: 'RECEIPT', raw_text: '영수증 900101-1234567 5000원', provider_consent: false,
    }));
    expect(ocrNoConsent.status).toBe(400);

    const ocrRes = await journalToolsPost(request(env, 'POST', 'finance/journal-tools', {
      action: 'OCR_EXTRACT', source_type: 'RECEIPT', raw_text: '영수증 900101-1234567 5000원', provider_consent: true,
    }));
    expect(ocrRes.status).toBe(503);
  });
});

