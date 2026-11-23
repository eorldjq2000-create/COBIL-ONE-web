import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as taxInvoicePost } from '../../src/app/api/v2/finance/tax-invoices/route';
import { createFinanceEnv, destroyFinanceEnv, request, type FinanceEnv } from './fixtures/w4_f_env';

describe('PGR181: 세금계산서 기본 과세코드 3종 자동 시드 및 자사·거래처 자동 연결', () => {
  let env: FinanceEnv;

  beforeAll(async () => {
    env = await createFinanceEnv();
  });

  afterAll(async () => {
    await destroyFinanceEnv(env);
  });

  it('과세 코드·자사 party 없이 매출 세금계산서를 SAVE 하면 3종 시드 후 201로 저장된다', async () => {
    const preCodes = await env.admin.query(
      `SELECT code FROM app.tax_code WHERE company_id = $1`,
      [env.seed.companyAId]
    );
    expect(preCodes.rowCount).toBe(0);

    const res = await taxInvoicePost(
      request(env, 'POST', 'finance/tax-invoices', {
        action: 'SAVE',
        issue_date: '2026-11-23',
        supplier_party_id: env.seed.companyAId,
        counterparty_name: '신규거래처A',
        vat_direction: 'SALES',
        vat_tax_type: 'TAXABLE',
        lines: [{ description: 'SaaS 구독료', quantity: '1', unit_price_krw: '100000' }],
      })
    );
    expect(res.status).toBe(201);
    const invoice = await res.json();
    expect(invoice.status).toBe('DRAFT');
    expect(invoice.supply_amount_krw).toBe('100000');
    expect(invoice.tax_amount_krw).toBe('10000');
    expect(invoice.supplier_party_id).toBeTruthy();
    expect(invoice.customer_party_id).toBeTruthy();
    expect(invoice.supplier_party_id).not.toBe(invoice.customer_party_id);

    const seeded = await env.admin.query<{ code: string; rate: string; deductible: boolean }>(
      `SELECT code, rate::text, deductible FROM app.tax_code WHERE company_id = $1 ORDER BY code`,
      [env.seed.companyAId]
    );
    expect(seeded.rows).toEqual([
      { code: 'EXEMPT0', rate: '0.000000', deductible: false },
      { code: 'VAT10', rate: '0.100000', deductible: true },
      { code: 'ZERO0', rate: '0.000000', deductible: true },
    ]);
  });

  it('영세·면세 매출과 매입 세금계산서도 기본 과세코드·자사 매입자로 저장된다', async () => {
    const zeroRes = await taxInvoicePost(
      request(env, 'POST', 'finance/tax-invoices', {
        action: 'SAVE',
        issue_date: '2026-11-23',
        supplier_party_id: env.seed.companyAId,
        counterparty_name: '수출고객사',
        vat_direction: 'SALES',
        vat_tax_type: 'ZERO_RATE',
        lines: [{ description: '수출 용역', quantity: '2', unit_price_krw: '50000' }],
      })
    );
    const zeroBody = await zeroRes.json();
    expect({ status: zeroRes.status, body: zeroBody }).toEqual({
      status: 201,
      body: expect.objectContaining({ tax_amount_krw: '0' }),
    });

    const purchaseRes = await taxInvoicePost(
      request(env, 'POST', 'finance/tax-invoices', {
        action: 'SAVE',
        issue_date: '2026-11-23',
        customer_party_id: env.seed.companyAId,
        counterparty_name: '신규공급사B',
        vat_direction: 'PURCHASE',
        vat_tax_type: 'EXEMPT',
        lines: [{ description: '면세 품목', quantity: '1', unit_price_krw: '30000' }],
      })
    );
    const pur = await purchaseRes.json();
    expect({ status: purchaseRes.status, body: pur }).toEqual({
      status: 201,
      body: expect.objectContaining({ tax_amount_krw: '0' }),
    });
    expect(pur.supplier_party_id).not.toBe(pur.customer_party_id);
  });
});
