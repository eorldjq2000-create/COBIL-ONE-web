import { describe, it, expect } from 'vitest';
import {
  actionsForRow,
  validateReasonText,
  validateNoteText,
  errorTextFor,
  parseServerError,
  formatChangedAt,
} from './setupFeeRows.logic';

describe('setupFeeRows.logic', () => {
  it('actionsForRow tests all 6 combinations (3 states x LIVE, TEST)', () => {
    // UNBILLED
    expect(actionsForRow({ status: 'LIVE', setup_fee: { state: 'UNBILLED' } })).toEqual({
      next: { state: 'BILLED', label: '청구함' }, rollback: null,
    });
    expect(actionsForRow({ status: 'TEST', setup_fee: { state: 'UNBILLED' } })).toEqual({
      next: { state: 'BILLED', label: '청구함' }, rollback: null,
    });

    // BILLED
    expect(actionsForRow({ status: 'LIVE', setup_fee: { state: 'BILLED' } })).toEqual({
      next: { state: 'PAID', label: '입금 확인' },
      rollback: { state: 'UNBILLED', label: '되돌리기', enabled: true },
    });
    expect(actionsForRow({ status: 'TEST', setup_fee: { state: 'BILLED' } })).toEqual({
      next: { state: 'PAID', label: '입금 확인' },
      rollback: { state: 'UNBILLED', label: '되돌리기', enabled: true },
    });

    // PAID
    expect(actionsForRow({ status: 'LIVE', setup_fee: { state: 'PAID' } })).toEqual({
      next: null,
      rollback: { state: 'BILLED', label: '되돌리기', enabled: false, reason: '운영 중인 거래처는 되돌릴 수 없습니다' },
    });
    expect(actionsForRow({ status: 'TEST', setup_fee: { state: 'PAID' } })).toEqual({
      next: null,
      rollback: { state: 'BILLED', label: '되돌리기', enabled: true },
    });
  });

  it('validateReasonText and validateNoteText boundary checks (0, 1, 200, 201, whitespace)', () => {
    // Reason: 1-200 chars trimmed
    expect(validateReasonText('').valid).toBe(false);
    expect(validateReasonText('   ').valid).toBe(false);
    expect(validateReasonText('a').valid).toBe(true);
    expect(validateReasonText('a'.repeat(200)).valid).toBe(true);
    expect(validateReasonText('a'.repeat(201)).valid).toBe(false);
    expect(validateReasonText(' ' + 'a'.repeat(200) + ' ').valid).toBe(true);

    // Note: 0-200 chars
    expect(validateNoteText('').valid).toBe(true);
    expect(validateNoteText('   ').valid).toBe(true);
    expect(validateNoteText('a').valid).toBe(true);
    expect(validateNoteText('a'.repeat(200)).valid).toBe(true);
    expect(validateNoteText('a'.repeat(201)).valid).toBe(false);
  });

  it('errorTextFor handles all known and unknown error codes', () => {
    expect(errorTextFor('AUTH_FORBIDDEN')).toBe('최고 관리자만 바꿀 수 있습니다');
    expect(errorTextFor('INVALID_FEE_TRANSITION')).toBe('이 순서로는 바꿀 수 없습니다(미청구 → 청구함 → 입금 확인)');
    expect(errorTextFor('PARTNER_LIVE')).toBe('운영 중인 거래처는 되돌릴 수 없습니다');
    expect(errorTextFor('REASON_REQUIRED')).toBe('되돌리기 사유(1~200자)를 입력하세요');
    expect(errorTextFor('PARTNER_NOT_FOUND')).toBe('거래처를 찾을 수 없습니다');
    expect(errorTextFor('RATE_LIMIT_EXCEEDED')).toBe('잠시 뒤 다시 시도하세요');
    expect(errorTextFor('UNKNOWN_CODE')).toBe('처리하지 못했습니다');
  });

  it('parseServerError handles variants', () => {
    expect(parseServerError('AUTH_FORBIDDEN: Access denied')).toEqual({
      code: 'AUTH_FORBIDDEN',
      detail: 'Access denied',
    });
    expect(parseServerError('Simple error without colon')).toEqual({
      code: '',
      detail: 'Simple error without colon',
    });
    expect(parseServerError('')).toEqual({
      code: '',
      detail: '',
    });
    expect(parseServerError('lowercase_prefix: detail')).toEqual({
      code: '',
      detail: 'lowercase_prefix: detail',
    });
  });

  it('formatChangedAt formats dates properly in KST', () => {
    expect(formatChangedAt(null)).toBe('—');
    expect(formatChangedAt(0)).toBe('1970-01-01');

    // UTC 2026-10-10 15:30 -> KST (+9h) is 2026-10-11 00:30
    const utcTimestamp = Date.UTC(2026, 9, 10, 15, 30, 0); // Month is 0-indexed: 9 = October
    expect(formatChangedAt(utcTimestamp)).toBe('2026-10-11');
  });
});
