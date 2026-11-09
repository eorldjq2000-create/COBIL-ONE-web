import { describe, expect, it } from 'vitest';
import { journalSchema, lineSchema, money, positiveMoney } from './schema';
import { maskSensitiveInfo } from './journalTools';
import { assetsSchema } from './assets';
import { treasurySchema } from './treasury';
import { statementsQuerySchema } from './statements';

describe('W4 journal schemas and unit rules', () => {
  const accountA = '11111111-1111-4111-8111-111111111111';
  const accountB = '22222222-2222-4222-8222-222222222222';

  it('validates balanced journal schema', () => {
    const valid = {
      header: { posting_date: '2026-11-09', description: 'Test Entry' },
      lines: [
        { account_id: accountA, base_debit_amount: '5000', base_credit_amount: '0' },
        { account_id: accountB, base_debit_amount: '0', base_credit_amount: '5000' },
      ],
    };
    expect(journalSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects unbalanced journal entries', () => {
    const unbalanced = {
      header: { posting_date: '2026-11-09', description: 'Test Entry' },
      lines: [
        { account_id: accountA, base_debit_amount: '5000', base_credit_amount: '0' },
        { account_id: accountB, base_debit_amount: '0', base_credit_amount: '4999' },
      ],
    };
    expect(journalSchema.safeParse(unbalanced).success).toBe(false);
  });

  it('rejects lines with both debit and credit or zero on both', () => {
    expect(lineSchema.safeParse({
      account_id: accountA, base_debit_amount: '100', base_credit_amount: '100',
    }).success).toBe(false);

    expect(lineSchema.safeParse({
      account_id: accountA, base_debit_amount: '0', base_credit_amount: '0',
    }).success).toBe(false);
  });

  it('validates money string format and overflow boundaries', () => {
    expect(money.safeParse('1000').success).toBe(true);
    expect(money.safeParse('0').success).toBe(true);
    expect(money.safeParse('-100').success).toBe(false);
    expect(money.safeParse('100.50').success).toBe(false);
    expect(money.safeParse('9223372036854775807').success).toBe(true);
    expect(money.safeParse('9223372036854775808').success).toBe(false);
    expect(positiveMoney.safeParse('0').success).toBe(false);
    expect(positiveMoney.safeParse('1').success).toBe(true);
  });

  it('masks sensitive RRN and bank account info in journal tools', () => {
    const raw = '고객 주민번호: 900101-1234567, 계좌: 123-456-789012 결제 완료';
    const masked = maskSensitiveInfo(raw);
    expect(masked).not.toContain('900101-1234567');
    expect(masked).toContain('******-*******');
    expect(masked).not.toContain('123-456-789012');
  });

  it('validates assets schema actions', () => {
    expect(assetsSchema.safeParse({
      action: 'SCHEDULE',
      fixed_asset_id: accountA,
    }).success).toBe(true);

    expect(assetsSchema.safeParse({
      action: 'POST_DEPRECIATION',
      schedule_id: accountA,
      row_version: '1',
      depreciation_expense_account_id: accountA,
      accumulated_depreciation_account_id: accountB,
    }).success).toBe(true);

    expect(assetsSchema.safeParse({
      action: 'DISPOSE',
      fixed_asset_id: accountA,
      row_version: '1',
      disposal_date: '2026-11-09',
      disposal_proceeds_krw: '1000',
      asset_account_id: accountA,
      accumulated_depreciation_account_id: accountB,
      gain_loss_account_id: accountB,
    }).success).toBe(true);
  });

  it('validates treasury and statements query schemas', () => {
    expect(treasurySchema.safeParse({
      action: 'CREATE_PLAN',
      version_no: 'V1',
      horizon_start: '2026-01-01',
      horizon_end: '2026-12-31',
    }).success).toBe(true);

    expect(statementsQuerySchema.safeParse({
      type: 'TRIAL_BALANCE',
      from: '2026-01-01',
      to: '2026-12-31',
    }).success).toBe(true);

    expect(statementsQuerySchema.safeParse({
      type: 'INCOME_STATEMENT',
      from: '2026-12-31',
      to: '2026-01-01',
    }).success).toBe(false);
  });
});
