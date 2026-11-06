import type { Client } from 'pg';
import type { SeedData } from './seed';

export async function seedLaneRows(admin: Client, seed: SeedData) {
  const ids: Record<string, string> = {};
  const insert = async (table: string, values: Record<string, unknown>) => {
    const row = { company_id: seed.companyAId, ...values };
    const columns = Object.keys(row);
    const params = columns.map((_, index) => `$${index + 1}`);
    const result = await admin.query(
      `INSERT INTO app.${table} (${columns.join(',')})
       VALUES (${params.join(',')}) RETURNING id`, Object.values(row)
    );
    ids[table] = result.rows[0].id;
    return result.rows[0].id as string;
  };

  await insert('bank_account', {
    bank_code: 'TEST', account_ciphertext: Buffer.from('synthetic-cipher'),
    account_hmac: Buffer.from('synthetic-hmac'), masked_account: '***TEST',
  });
  await insert('bank_transaction', {
    bank_account_id: ids.bank_account, provider: 'TEST',
    provider_transaction_id: 'TEST-TX', raw_payload: { personal: 'synthetic' },
    raw_hash: Buffer.from('synthetic-hash'), occurred_at: '2026-11-01T01:00:00Z',
    amount_krw: '100',
  });
  await insert('corporate_card', {
    card_token: 'synthetic-token', masked_card_no: '****TEST',
    holder_member_id: seed.memberAId,
  });
  await insert('employee', {
    employee_no: 'R6-EMP', name: '시험 사원', hired_on: '2026-01-01',
  });
  await insert('pay_component', {
    code: 'R6-SALARY', name: '기본급', component_type: 'EARNING',
    taxable: true, formula: { amount: 100 }, valid_from: '2026-01-01',
  });
  await insert('payroll_run', {
    document_no: 'PAY-SEED', period_start: '2026-11-01', period_end: '2026-11-30',
    formula_version: 'v1', input_snapshot: { personal: 'synthetic' },
  });
  await insert('payroll_result', {
    payroll_run_id: ids.payroll_run, employee_id: ids.employee,
    attribution_month: '2026-11-01', gross_amount_krw: '100',
    deduction_amount_krw: '10', net_amount_krw: '90',
    encrypted_bank_account: Buffer.from('synthetic-cipher'),
    calculation_snapshot: { personal: 'synthetic' },
  });
  await insert('payroll_result_line', {
    payroll_result_id: ids.payroll_result, pay_component_id: ids.pay_component,
    amount_krw: '100', basis_snapshot: { personal: 'synthetic' },
  });
  await insert('insurance_profile', {
    employee_id: ids.employee, insurance_type: 'TEST', acquired_on: '2026-01-01',
  });
  await insert('insurance_event', {
    insurance_profile_id: ids.insurance_profile, event_type: 'ACQUIRE',
    event_date: '2026-11-01', payload_snapshot: { personal: 'synthetic' },
  });
  await insert('withholding_filing', {
    document_no: 'WHT-SEED', period_month: '2026-11-01',
    input_snapshot: { personal: 'synthetic' },
  });
  await insert('year_end_settlement', {
    tax_year: 2026, employee_id: ids.employee,
    input_snapshot: { personal: 'synthetic' }, result_snapshot: { amount: 100 },
  });
  const year = await admin.query(
    'SELECT id FROM app.fiscal_year WHERE company_id = $1', [seed.companyAId]
  );
  ids.fiscal_year = year.rows[0].id;
  const bRes = await admin.query(
    `INSERT INTO app.expense_claim (company_id, claimant_id, expense_date, document_no)
     VALUES ($1, $2, '2026-11-01', 'EXP-2026-B001') RETURNING id`,
    [seed.companyBId, seed.memberBId]
  );
  ids.companyBExpenseClaim = bRes.rows[0].id;
  return ids;
}
