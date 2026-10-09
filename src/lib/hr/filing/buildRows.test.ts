import { describe, expect, it } from 'vitest';
import { COMWEL_ACQ_2026 } from './forms/COMWEL_ACQ_2026';
import { COMWEL_LOSE_2026 } from './forms/COMWEL_LOSE_2026';
import { buildFilingRowsForForm } from './buildRows';
import { buildFilingRow } from '../insurance/filingRows.logic';
import type { InsuranceEvent, InsuranceStatus } from '../insurance/types';
import type { HrFilingProfile } from '../insurance/filingColumns';

describe('buildRows (§10-5)', () => {
  const profile: HrFilingProfile = {
    company_name: '(주)테스트',
    employer_name: '대표자',
    business_reg_no: '1234567890',
    insurance_site_no: '98765432100',
  };

  const sampleAcqEvent: InsuranceEvent = {
    id: 'evt_1',
    uid: 'user_1',
    type: 'ACQUIRE',
    event_date: '2026-03-01',
    employee_name: '홍길동',
    reason_code: '1',
    source: 'MANUAL',
    filing_state: 'DRAFT',
    layoutVerified: false,
    created_at: '2026-03-01T00:00:00Z',
  };

  const sampleStatus: InsuranceStatus = {
    uid: 'user_1',
    employee_name: '홍길동',
    work_type: 'REGULAR',
    coverage: {
      pension: true,
      health: true,
      employment: true,
      industrial: true,
    },
    acquired_at: '2026-03-01',
    lost_at: null,
    standard_monthly_income: 3500000,
    state: 'ACTIVE',
    updated_at: '2026-03-01T00:00:00Z',
    updated_by: 'system',
  };

  it('기존 buildFilingRow 결과와 내부 표준 열 값이 일치함 (회귀 0, resident_no는 빈값)', () => {
    const baseRow = buildFilingRow({
      event: sampleAcqEvent,
      status: sampleStatus,
      profile,
    }) as Record<string, any>;

    const rows = buildFilingRowsForForm(COMWEL_ACQ_2026, {
      events: [sampleAcqEvent],
      statuses: [sampleStatus],
      profile,
    });

    expect(rows).toHaveLength(1);
    const formRow = rows[0];

    expect(formRow.uid).toBe('user_1');
    expect(formRow.resident_no).toBe('');
    expect(formRow.employee_name).toBe(baseRow.employee_name);
    expect(formRow.acquired_at).toBe(baseRow.acquired_at);
    expect(formRow.standard_monthly_income).toBe(baseRow.standard_monthly_income);
    expect(formRow.reason_code).toBe(baseRow.reason_code);
  });

  it('보충 입력(supplements)이 제공되면 우선 적용됨', () => {
    const rows = buildFilingRowsForForm(COMWEL_ACQ_2026, {
      events: [sampleAcqEvent],
      statuses: [sampleStatus],
      profile,
      supplements: {
        user_1: {
          reason_code: '2', // 기존 '1'에서 '2'로 보충 오버라이드
          resident_no: '9001011234568', // 보충에 주민번호를 넣어도 빈값 고정이어야 함
        },
      },
    });

    expect(rows[0].reason_code).toBe('2');
    expect(rows[0].resident_no).toBe('');
  });

  it('excludedUids에 포함된 대상자는 행 생성에서 제외됨', () => {
    const event2: InsuranceEvent = {
      ...sampleAcqEvent,
      id: 'evt_2',
      uid: 'user_2',
      employee_name: '이순신',
    };

    const rows = buildFilingRowsForForm(COMWEL_ACQ_2026, {
      events: [sampleAcqEvent, event2],
      statuses: [sampleStatus],
      profile,
      excludedUids: ['user_2'],
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].uid).toBe('user_1');
  });

  it('상실 서식(LOSE)에서도 정상 작동', () => {
    const sampleLoseEvent: InsuranceEvent = {
      id: 'evt_lose_1',
      uid: 'user_1',
      type: 'LOSE',
      event_date: '2026-03-31',
      employee_name: '홍길동',
      reason_code: '11',
      source: 'MANUAL',
      filing_state: 'DRAFT',
      layoutVerified: false,
      created_at: '2026-03-31T00:00:00Z',
    };

    const rows = buildFilingRowsForForm(COMWEL_LOSE_2026, {
      events: [sampleLoseEvent],
      profile,
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].lost_at).toBe('2026-03-31');
    expect(rows[0].reason_code).toBe('11');
    expect(rows[0].resident_no).toBe('');
  });
});
