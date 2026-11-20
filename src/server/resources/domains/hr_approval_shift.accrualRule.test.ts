import { describe, expect, it } from 'vitest';
import { leavePoliciesResource } from './hr_approval_shift';

const base = { code: 'ANNUAL_X', name: '연차', valid_from: '2026-01-01' };
const statutory = { v: 1, unit: 'HOUR', accrual: 'STATUTORY_ANNUAL' };

describe('PGR152 leave-policies accrual_rule 는 빈 객체만', () => {
  it('생성: {} 만 통과, 법정 v1·모르는 키·배열·누락은 실패', () => {
    const create = leavePoliciesResource.createSchema;
    expect(create.safeParse({ ...base, accrual_rule: {} }).success).toBe(true);
    expect(create.safeParse({ ...base, accrual_rule: statutory }).success).toBe(false);
    expect(create.safeParse({ ...base, accrual_rule: { foo: 1 } }).success).toBe(false);
    expect(create.safeParse({ ...base, accrual_rule: [] }).success).toBe(false);
    expect(create.safeParse(base).success).toBe(false);
  });

  it('수정: 없거나 {} 면 통과, 법정 v1·모르는 키는 실패', () => {
    const update = leavePoliciesResource.updateSchema;
    if (!update) throw new Error('updateSchema 없음');
    expect(update.safeParse({ name: '연차2' }).success).toBe(true);
    expect(update.safeParse({ accrual_rule: {} }).success).toBe(true);
    expect(update.safeParse({ accrual_rule: statutory }).success).toBe(false);
    expect(update.safeParse({ accrual_rule: { accrual: 'STATUTORY_MONTHLY' } }).success).toBe(false);
  });
});
