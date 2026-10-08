import { describe, it, expect } from 'vitest';
import type { InsuranceEvent, InsuranceStatus } from './types';
import type { HrFilingProfile } from './filingColumns';
import {
  buildFilingRow,
  buildFilingRows,
  sanitizeEmployeeName,
  type AcquireFilingRow,
  type LoseFilingRow,
} from './filingRows.logic';

const validProfile: HrFilingProfile = {
  business_reg_no: '123-45-67890',
  insurance_site_no: '98765432100',
  employer_name: '대표자',
  company_name: '코빌테크',
};

describe('filingRows.logic', () => {
  it('ACQUIRE 이벤트 변환: 표준 항목 및 4종 가입 대상 Y/N 검증', () => {
    const event: InsuranceEvent = {
      id: 'ACQUIRE_user1_2026-03-01',
      type: 'ACQUIRE',
      uid: 'user1',
      employee_name: '홍길동',
      event_date: '2026-03-01',
      reason_code: '1',
      source: 'REGISTER_STAFF',
      filing_state: 'DRAFT',
      layoutVerified: false,
      created_at: '2026-03-01 09:00:00',
    };
    const status: InsuranceStatus = {
      uid: 'user1',
      employee_name: '홍길동',
      work_type: '정규직',
      coverage: { pension: true, health: true, employment: true, industrial: true },
      acquired_at: '2026-03-01',
      lost_at: null,
      standard_monthly_income: 3000000,
      state: 'ACTIVE',
      updated_at: '2026-03-01 09:00:00',
      updated_by: 'admin',
    };

    const row = buildFilingRow({ event, status, profile: validProfile }) as AcquireFilingRow;
    expect(row.type).toBe('ACQUIRE');
    expect(row.성명).toBe('홍길동');
    expect(row.주민등록번호).toBe('');
    expect(row.취득일).toBe('2026-03-01');
    expect(row.보수월액).toBe(3000000);
    expect(row.국민연금).toBe('Y');
    expect(row.건강보험).toBe('Y');
    expect(row.고용보험).toBe('Y');
    expect(row.산재보험).toBe('Y');
    expect(row.사유코드).toBe('1');
    expect(row.missing).toEqual([]);
    expect(row.layoutVerified).toBe(false);
  });

  it('LOSE 이벤트 변환: 상실일 및 상실사유코드 검증', () => {
    const event: InsuranceEvent = {
      id: 'LOSE_user2_2026-06-30',
      type: 'LOSE',
      uid: 'user2',
      employee_name: '김철수',
      event_date: '2026-07-01',
      reason_code: '11',
      source: 'LEAVE_COMPANY',
      filing_state: 'DRAFT',
      layoutVerified: false,
      created_at: '2026-06-30 18:00:00',
    };

    const row = buildFilingRow({ event, status: null, profile: validProfile }) as LoseFilingRow;
    expect(row.type).toBe('LOSE');
    expect(row.성명).toBe('김철수');
    expect(row.주민등록번호).toBe('');
    expect(row.상실일).toBe('2026-07-01');
    expect(row.상실사유코드).toBe('11');
    expect(row.missing).toEqual([]);
  });

  it('변형 입력: 이름에 콤마, 따옴표, 개행, =cmd 포함 시 안전하게 보존', () => {
    const weirdName = '이름,=cmd"테스트\n줄바꿈';
    const sanitized = sanitizeEmployeeName(weirdName);
    expect(sanitized).toContain('=cmd');
    expect(sanitized).toContain('줄바꿈');
  });

  it('변형 입력: 주민번호 13자리가 이름에 유입되어도 출력에 13자리 숫자열 0건', () => {
    const maliciousNames = [
      '홍길동 950101-1234567',
      '김철수 9002021234567',
      '이영희 850303-2345678 참고',
      '박민수 1234567890123 비정형',
    ];

    for (const raw of maliciousNames) {
      const sanitized = sanitizeEmployeeName(raw);
      // 13자리 연속 숫자(또는 하이픈 구분 13자리 주민번호 형태)가 전혀 없어야 함
      const matches13 = sanitized.match(/(?<!\d)\d{13}(?!\d)/g) || [];
      const matchesRrn = sanitized.match(/\d{6}-?\d{7}/g) || [];
      expect(matches13.length).toBe(0);
      expect(matchesRrn.length).toBe(0);
    }
  });

  it('변형 입력: 보수월액 null 시 행은 생성되되 missing에 표시', () => {
    const event: InsuranceEvent = {
      id: 'ACQUIRE_user3_2026-01-01',
      type: 'ACQUIRE',
      uid: 'user3',
      employee_name: '박영희',
      event_date: '2026-01-01',
      source: 'REGISTER_STAFF',
      filing_state: 'DRAFT',
      layoutVerified: false,
      created_at: '2026-01-01 09:00:00',
    };
    const row = buildFilingRow({ event, status: null, profile: validProfile }) as AcquireFilingRow;
    expect(row.보수월액).toBeNull();
    expect(row.missing).toContain('standard_monthly_income');
  });

  it('변형 입력: 사업장 정보 누락 시 Err 발생', () => {
    const event: InsuranceEvent = {
      id: 'ACQUIRE_user4_2026-01-01',
      type: 'ACQUIRE',
      uid: 'user4',
      employee_name: '최민수',
      event_date: '2026-01-01',
      source: 'REGISTER_STAFF',
      filing_state: 'DRAFT',
      layoutVerified: false,
      created_at: '2026-01-01 09:00:00',
    };
    expect(() =>
      buildFilingRow({
        event,
        status: null,
        profile: null as unknown as HrFilingProfile,
      })
    ).toThrow('사업장 정보가 누락되었습니다.');
  });

  it('결정적 변환: 같은 이벤트 2회 변환 시 결과가 완벽히 동일해야 함', () => {
    const event: InsuranceEvent = {
      id: 'ACQUIRE_det_2026-01-01',
      type: 'ACQUIRE',
      uid: 'det1',
      employee_name: '정형석',
      event_date: '2026-01-01',
      reason_code: '1',
      source: 'APPROVE_STAFF',
      filing_state: 'DRAFT',
      layoutVerified: false,
      created_at: '2026-01-01 10:00:00',
    };
    const run1 = buildFilingRow({ event, status: null, profile: validProfile });
    const run2 = buildFilingRow({ event, status: null, profile: validProfile });
    expect(run1).toEqual(run2);
  });

  it('buildFilingRows 다중 이벤트 일괄 변환', () => {
    const events: InsuranceEvent[] = [
      {
        id: 'ACQUIRE_1_2026-01-01',
        type: 'ACQUIRE',
        uid: 'u1',
        employee_name: '사용자1',
        event_date: '2026-01-01',
        source: 'MANUAL',
        filing_state: 'DRAFT',
        layoutVerified: false,
        created_at: '2026-01-01 10:00:00',
      },
      {
        id: 'LOSE_2_2026-01-02',
        type: 'LOSE',
        uid: 'u2',
        employee_name: '사용자2',
        event_date: '2026-01-02',
        source: 'LEAVE_COMPANY',
        filing_state: 'DRAFT',
        layoutVerified: false,
        created_at: '2026-01-02 10:00:00',
      },
    ];

    const rows = buildFilingRows({ events, profile: validProfile });
    expect(rows.length).toBe(2);
    expect(rows[0].type).toBe('ACQUIRE');
    expect(rows[1].type).toBe('LOSE');
  });
});
