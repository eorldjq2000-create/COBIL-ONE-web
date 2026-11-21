import { describe, expect, it } from 'vitest';
import { policyBlock, requestShapeError, type RequestablePolicy, validStatutoryUnits } from './leaveRequestRules';

const base: RequestablePolicy = { code: 'CUSTOM_X', accrual: null, valid_from: '2025-01-01', valid_to: null, branch_id: null };
const day = { from: '2025-06-20', to: '2025-06-20' };

describe('PGR165 policyBlock — 정책을 이 기간·지점·방식에서 신청할 수 있는가', () => {
  it('유효 기간: 시작 전·끝난 뒤는 INVALID, 끝나는 날 당일은 통과', () => {
    expect(policyBlock(base, day, 'HIRE_DATE', 'b1')).toBeNull();
    expect(policyBlock({ ...base, valid_from: '2025-06-21' }, day, 'HIRE_DATE', 'b1')).toBe('INVALID');
    expect(policyBlock({ ...base, valid_to: '2025-06-22' }, { from: '2025-06-20', to: '2025-06-23' }, 'HIRE_DATE', 'b1')).toBe('INVALID');
    expect(policyBlock({ ...base, valid_to: '2025-06-23' }, { from: '2025-06-20', to: '2025-06-23' }, 'HIRE_DATE', 'b1')).toBeNull();
  });
  it('지점: 정책 지점이 있으면 같은 지점만', () => {
    expect(policyBlock({ ...base, branch_id: 'b2' }, day, 'HIRE_DATE', 'b1')).toBe('INVALID');
    expect(policyBlock({ ...base, branch_id: 'b1' }, day, 'HIRE_DATE', 'b1')).toBeNull();
    expect(policyBlock({ ...base, branch_id: 'b1' }, day, 'HIRE_DATE', null)).toBe('INVALID');
  });
  it('방식 OFF 면 법정 정책은 INVALID, 비법정은 통과', () => {
    expect(policyBlock({ ...base, accrual: 'STATUTORY_MONTHLY' }, day, 'OFF', 'b1')).toBe('INVALID');
    expect(policyBlock({ ...base, accrual: 'STATUTORY_ANNUAL' }, day, 'OFF', 'b1')).toBe('INVALID');
    expect(policyBlock({ ...base, accrual: 'STATUTORY_MONTHLY' }, day, 'HIRE_DATE', 'b1')).toBeNull();
    expect(policyBlock(base, day, 'OFF', 'b1')).toBeNull();
  });
  it('관리자 전용 유형은 NOT_REQUESTABLE, 기간이 틀리면 INVALID 가 먼저', () => {
    expect(policyBlock({ ...base, code: 'UNEXCUSED_ABSENCE' }, day, 'HIRE_DATE', 'b1')).toBe('NOT_REQUESTABLE');
    expect(policyBlock({ ...base, code: 'SICK' }, day, 'HIRE_DATE', 'b1')).toBeNull();
    expect(policyBlock({ ...base, code: 'UNEXCUSED_ABSENCE', valid_from: '2025-07-01' }, day, 'HIRE_DATE', 'b1')).toBe('INVALID');
  });
});

describe('PGR165 validStatutoryUnits — 법정 연차 시간', () => {
  it('하루는 1~8 정수, 여러 날은 8의 배수이고 8×달력일수 이하', () => {
    expect(validStatutoryUnits('8', '2025-06-20', '2025-06-20')).toBe(true);
    expect(validStatutoryUnits('1', '2025-06-20', '2025-06-20')).toBe(true);
    expect(validStatutoryUnits('9', '2025-06-20', '2025-06-20')).toBe(false);
    expect(validStatutoryUnits('4.5', '2025-06-20', '2025-06-20')).toBe(false);
    expect(validStatutoryUnits('0', '2025-06-20', '2025-06-20')).toBe(false);
    expect(validStatutoryUnits('16', '2025-06-23', '2025-06-24')).toBe(true);
    expect(validStatutoryUnits('12', '2025-06-23', '2025-06-24')).toBe(false);
    expect(validStatutoryUnits('24', '2025-06-23', '2025-06-24')).toBe(false);
    expect(validStatutoryUnits('24', '2025-06-23', '2025-06-25')).toBe(true);
  });
});

describe('PGR165 requestShapeError — 모든 정책의 기간·시간 모양', () => {
  it('종료가 시작 앞이면 LEAVE_RANGE_INVALID', () => {
    expect(requestShapeError('2025-06-23', '2025-06-22', '8')).toBe('LEAVE_RANGE_INVALID');
  });
  it('0 이하·숫자 아님·하루 24시간×달력일수 초과는 LEAVE_UNITS_INVALID', () => {
    expect(requestShapeError('2025-06-23', '2025-06-23', '0')).toBe('LEAVE_UNITS_INVALID');
    expect(requestShapeError('2025-06-23', '2025-06-23', '-1')).toBe('LEAVE_UNITS_INVALID');
    expect(requestShapeError('2025-06-23', '2025-06-23', 'x')).toBe('LEAVE_UNITS_INVALID');
    expect(requestShapeError('2025-06-23', '2025-06-23', '25')).toBe('LEAVE_UNITS_INVALID');
    expect(requestShapeError('2025-06-23', '2025-06-24', '49')).toBe('LEAVE_UNITS_INVALID');
  });
  it('경계값은 통과', () => {
    expect(requestShapeError('2025-06-23', '2025-06-23', '24')).toBeNull();
    expect(requestShapeError('2025-06-23', '2025-06-24', '48')).toBeNull();
    expect(requestShapeError('2025-06-23', '2025-06-23', '1.5')).toBeNull();
  });
});
