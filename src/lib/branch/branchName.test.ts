import { describe, expect, it } from 'vitest';
import { validateBranchName, RESERVED_BRANCH_NAMES } from './branchName';

describe('validateBranchName - 지점 이름 유효성 검사', () => {
  it('예약어 검사: 대소문자 무시 및 trim 후 예약어 매칭 시 RESERVED 실패', () => {
    expect(validateBranchName('본사')).toEqual({ ok: false, reason: 'RESERVED' });
    expect(validateBranchName(' HQ ')).toEqual({ ok: false, reason: 'RESERVED' });
    expect(validateBranchName('Common')).toEqual({ ok: false, reason: 'RESERVED' });
    expect(validateBranchName('공통')).toEqual({ ok: false, reason: 'RESERVED' });
    expect(validateBranchName('공용')).toEqual({ ok: false, reason: 'RESERVED' });
    expect(validateBranchName('전체')).toEqual({ ok: false, reason: 'RESERVED' });
    expect(validateBranchName('all')).toEqual({ ok: false, reason: 'RESERVED' });
    expect(validateBranchName('ALL')).toEqual({ ok: false, reason: 'RESERVED' });
  });

  it('빈 문자열 및 공백 검사: EMPTY 실패', () => {
    expect(validateBranchName('')).toEqual({ ok: false, reason: 'EMPTY' });
    expect(validateBranchName('   ')).toEqual({ ok: false, reason: 'EMPTY' });
    expect(validateBranchName(null)).toEqual({ ok: false, reason: 'EMPTY' });
    expect(validateBranchName(undefined)).toEqual({ ok: false, reason: 'EMPTY' });
  });

  it('길이 제한 검사: 40자 초과 시 TOO_LONG 실패', () => {
    const longName40 = '가'.repeat(40);
    const longName41 = '가'.repeat(41);
    expect(validateBranchName(longName40)).toEqual({ ok: true, name: longName40 });
    expect(validateBranchName(longName41)).toEqual({ ok: false, reason: 'TOO_LONG' });
  });

  it('금지 문자 검사: /, \\, . 시작 및 제어문자, #, [, ] 포함 시 INVALID_CHARS 실패', () => {
    expect(validateBranchName('/x')).toEqual({ ok: false, reason: 'INVALID_CHARS' });
    expect(validateBranchName('\\x')).toEqual({ ok: false, reason: 'INVALID_CHARS' });
    expect(validateBranchName('.x')).toEqual({ ok: false, reason: 'INVALID_CHARS' });
    expect(validateBranchName('a#b')).toEqual({ ok: false, reason: 'INVALID_CHARS' });
    expect(validateBranchName('지점[1]')).toEqual({ ok: false, reason: 'INVALID_CHARS' });
    expect(validateBranchName('지점]')).toEqual({ ok: false, reason: 'INVALID_CHARS' });
    expect(validateBranchName('지점\x00')).toEqual({ ok: false, reason: 'INVALID_CHARS' });
    expect(validateBranchName('지점\t1호점')).toEqual({ ok: false, reason: 'INVALID_CHARS' });
  });

  it('정상 지점명: 강남점, 부산 2호점 통과 및 공백 trim', () => {
    expect(validateBranchName('강남점')).toEqual({ ok: true, name: '강남점' });
    expect(validateBranchName('부산 2호점')).toEqual({ ok: true, name: '부산 2호점' });
    expect(validateBranchName('  강남점  ')).toEqual({ ok: true, name: '강남점' });
  });

  it('RESERVED_BRANCH_NAMES 상수 배열 노출 확인', () => {
    expect(RESERVED_BRANCH_NAMES).toContain('본사');
    expect(RESERVED_BRANCH_NAMES).toContain('HQ');
    expect(RESERVED_BRANCH_NAMES).toContain('공통');
  });
});
