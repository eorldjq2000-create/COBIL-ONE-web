import { describe, expect, it } from 'vitest';
import { validateInviteRows } from './inviteRows';

describe('validateInviteRows', () => {
  const baseOptions = {
    callerRole: 'master',
    callerRank: '대표',
    validBranches: ['강남본점', '판교지점'],
    todayKst: '2026-10-02',
  };

  it('validates normal row correctly with default rank', () => {
    const res = validateInviteRows([
      { 이름: '김민수', 부서: '영업', 사번: 'A-101', 입사일: '2026-09-01' },
    ], baseOptions);

    expect(res.valid).toBe(1);
    expect(res.invalid).toBe(0);
    expect(res.rows[0].ok).toBe(true);
    expect(res.rows[0].data?.rank).toBe('사원');
    expect(res.rows[0].data?.employee_id).toBe('A-101');
  });

  it('rejects empty name or name exceeding 50 chars', () => {
    const res = validateInviteRows([
      { 이름: '', 직급: '사원' },
      { 이름: '   ', 직급: '사원' },
      { 이름: 'a'.repeat(51), 직급: '사원' },
    ], baseOptions);

    expect(res.invalid).toBe(3);
    expect(res.rows[0].errors?.[0].code).toBe('NAME_REQUIRED');
    expect(res.rows[1].errors?.[0].code).toBe('NAME_REQUIRED');
    expect(res.rows[2].errors?.[0].code).toBe('NAME_TOO_LONG');
  });

  it('validates phone and rejects invalid phone', () => {
    const res = validateInviteRows([
      { 이름: '김일', 휴대폰: '010-1234-5678' },
      { 이름: '김이', 휴대폰: '010123' },
    ], baseOptions);

    expect(res.rows[0].ok).toBe(true);
    expect(res.rows[0].data?.phone).toBe('01012345678');
    expect(res.rows[1].ok).toBe(false);
    expect(res.rows[1].errors?.[0].code).toBe('PHONE_INVALID');
  });

  it('enforces caller rank permissions', () => {
    const managerOptions = {
      callerRole: 'admin',
      callerRank: '과장',
      todayKst: '2026-10-02',
    };

    const res = validateInviteRows([
      { 이름: '직원1', 직급: '대리' },
      { 이름: '직원2', 직급: '과장' },
      { 이름: '직원3', 직급: '부장' },
      { 이름: '직원4', 직급: '이사' },
    ], managerOptions);

    expect(res.rows[0].ok).toBe(true);
    expect(res.rows[1].ok).toBe(false);
    expect(res.rows[1].errors?.[0].code).toBe('RANK_NOT_ALLOWED');
    expect(res.rows[2].ok).toBe(false);
    expect(res.rows[2].errors?.[0].code).toBe('RANK_NOT_ALLOWED');
    expect(res.rows[3].ok).toBe(false);
    expect(res.rows[3].errors?.[0].code).toBe('RANK_UNKNOWN');
  });

  it('validates join date boundaries and calendar rules', () => {
    const res = validateInviteRows([
      { 이름: '윤년직원', 입사일: '2024-02-29' },
      { 이름: '평년오류', 입사일: '2023-02-29' },
      { 이름: '과거오류', 입사일: '1949-12-31' },
      { 이름: '미래오류', 입사일: '2099-01-01' },
    ], baseOptions);

    expect(res.rows[0].ok).toBe(true);
    expect(res.rows[1].ok).toBe(false);
    expect(res.rows[1].errors?.[0].code).toBe('DATE_INVALID');
    expect(res.rows[2].ok).toBe(false);
    expect(res.rows[2].errors?.[0].code).toBe('DATE_INVALID');
    expect(res.rows[3].ok).toBe(false);
    expect(res.rows[3].errors?.[0].code).toBe('DATE_INVALID');
  });

  it('validates branch against valid branch list', () => {
    const res = validateInviteRows([
      { 이름: '직원1', 지점: '강남본점' },
      { 이름: '직원2', 지점: '해운대점' },
    ], baseOptions);

    expect(res.rows[0].ok).toBe(true);
    expect(res.rows[1].ok).toBe(false);
    expect(res.rows[1].errors?.[0].code).toBe('UNKNOWN_BRANCH');
  });

  it('detects in-file duplicates for employee_id and name+phone', () => {
    const res = validateInviteRows([
      { 이름: '김민수', 사번: 'A-100', 휴대폰: '01011112222' },
      { 이름: '김민수', 사번: 'a-100', 휴대폰: '01033334444' },
      { 이름: '이영희', 사번: 'B-200', 휴대폰: '01055556666' },
      { 이름: '이영희', 사번: 'B-201', 휴대폰: '010-5555-6666' },
      { 이름: '박철수' },
      { 이름: '박철수' },
    ], baseOptions);

    // Row 2: 사번 A-100 duplicate
    expect(res.rows[1].ok).toBe(false);
    expect(res.rows[1].errors?.some(e => e.code === 'DUPLICATE_IN_FILE')).toBe(true);
    // Row 4: 이영희 01055556666 duplicate
    expect(res.rows[3].ok).toBe(false);
    expect(res.rows[3].errors?.some(e => e.code === 'DUPLICATE_IN_FILE')).toBe(true);
    // Row 5 & 6: phone is empty, so name alone without phone does not trigger duplicate
    expect(res.rows[4].ok).toBe(true);
    expect(res.rows[5].ok).toBe(true);
  });

  it('ignores resident id and bank account columns without storing them', () => {
    const res = validateInviteRows([
      { 이름: '김민수', 주민등록번호: '900101-1234567', 계좌번호: '110-123-456789' },
    ], baseOptions);

    expect(res.valid).toBe(1);
    expect(res.ignoredColumns).toContain('주민등록번호');
    expect(res.ignoredColumns).toContain('계좌번호');
    expect(res.rows[0].data).not.toHaveProperty('주민등록번호');
    expect(res.rows[0].data).not.toHaveProperty('계좌번호');
  });
});
