import { describe, it, expect } from 'vitest';
import {
  buildRowsForBatch,
  injectRrn,
  nonPiiPayloadHash,
  type BatchLike,
} from './batchFileRows';
import { COMWEL_ACQ_2026 } from '@/lib/hr/filing/forms/COMWEL_ACQ_2026';
import { COMWEL_WAGE_TOTAL_2026 } from '@/lib/hr/filing/forms/COMWEL_WAGE_TOTAL_2026';
import { COMWEL_DAILY_WORK_2026 } from '@/lib/hr/filing/forms/COMWEL_DAILY_WORK_2026';
import { NTS_WITHHOLDING_2026 } from '@/lib/hr/filing/forms/NTS_WITHHOLDING_2026';
import type { InsuranceEvent, InsuranceStatus } from '@/lib/hr/insurance/types';
import type { HrFilingProfile } from '@/lib/hr/insurance/filingColumns';

describe('batchFileRows', () => {
  const profile: HrFilingProfile = {
    company_name: '테스트회사',
    employer_name: '홍길동',
    business_reg_no: '123-45-67890',
    insurance_site_no: '12345678901',
    phone: '02-1234-5678',
  };

  it('buildRowsForBatch builds ACQ rows with excluded lines removed', () => {
    const batch: BatchLike = {
      lines: [
        { uid: 'u1', employee_name: '김철수', event_id: 'e1', excluded: false },
        { uid: 'u2', employee_name: '이영희', event_id: 'e2', excluded: true },
      ],
    };
    const events = [
      { id: 'e1', uid: 'u1', event_date: '2026-03-01', user_name: '김철수' } as unknown as InsuranceEvent,
      { id: 'e2', uid: 'u2', event_date: '2026-03-01', user_name: '이영희' } as unknown as InsuranceEvent,
    ];
    const statuses = [
      { uid: 'u1', employee_name: '김철수' } as InsuranceStatus,
      { uid: 'u2', employee_name: '이영희' } as InsuranceStatus,
    ];

    const rows = buildRowsForBatch(COMWEL_ACQ_2026, batch, {
      fingerprints: [],
      events,
      statuses,
      profile,
    });

    expect(rows).toHaveLength(1);
    expect(rows[0].uid).toBe('u1');
    expect(rows[0].resident_no).toBe('');
  });

  it('buildRowsForBatch builds WAGE_TOTAL and DAILY_WORK rows', () => {
    const wageBatch: BatchLike = {
      period: '2026',
      lines: [{ uid: 'u1', excluded: false }],
    };
    const wageRows = buildRowsForBatch(COMWEL_WAGE_TOTAL_2026, wageBatch, {
      fingerprints: [],
      aggregates: [{
        uid: 'u1',
        employee_name: '김철수',
        annual: { gross: 30000000, taxablePay: 28000000, nonTaxable: 2000000 } as any,
        monthsCount: 12,
      } as any],
    });
    expect(wageRows).toHaveLength(1);
    expect(wageRows[0].annual_wage_total).toBe(30000000);
    expect(wageRows[0].resident_no).toBe('');

    const dailyBatch: BatchLike = {
      period: '2026-05',
      lines: [{ uid: 'w1', excluded: false, supplement: { work_days: 10, monthly_wage: 1500000 } }],
    };
    const dailyRows = buildRowsForBatch(COMWEL_DAILY_WORK_2026, dailyBatch, {
      fingerprints: [],
      workers: [{ uid: 'w1', employee_name: '박일용' }],
    });
    expect(dailyRows).toHaveLength(1);
    expect(dailyRows[0].work_days).toBe(10);
    expect(dailyRows[0].resident_no).toBe('');
  });

  it('buildRowsForBatch builds WITHHOLDING_STATEMENT rows', () => {
    const batch: BatchLike = {
      period: '2026',
      lines: [{ uid: 'u1', excluded: false }],
    };
    const settlements = [{
      uid: 'u1',
      employee_name: '정정산',
      annual: { gross: 40000000, non_taxable: 1000000, taxable: 39000000 },
      computed: { insurance_total: 3000000, income_tax: 1500000, local_tax: 150000, net_tax: 1650000 },
    }];
    const rows = buildRowsForBatch(NTS_WITHHOLDING_2026, batch, {
      fingerprints: [],
      settlements,
    });
    expect(rows).toHaveLength(1);
    expect(rows[0].employee_name).toBe('정정산');
    expect(rows[0].gross_pay).toBe(40000000);
    expect(rows[0].resident_no).toBe('');
  });

  it('injectRrn keeps original rows immutable and normalizes rrn', () => {
    const originalRows = [
      { uid: 'u1', resident_no: '', employee_name: '김철수' },
      { uid: 'u2', resident_no: '', employee_name: '이영희' },
    ];
    const rrnMap = {
      u1: '900101-1234567',
      u2: '9502022345678',
    };

    const injected = injectRrn(originalRows, rrnMap);

    expect(originalRows[0].resident_no).toBe('');
    expect(originalRows[1].resident_no).toBe('');
    expect(injected[0].resident_no).toBe('9001011234567');
    expect(injected[1].resident_no).toBe('9502022345678');
  });

  it('nonPiiPayloadHash produces identical hash for same rows with different RRNs', () => {
    const rowsA = [
      { uid: 'u1', resident_no: '9001011234567', employee_name: '김철수', acq_date: '20260301' },
    ];
    const rowsB = [
      { uid: 'u1', resident_no: '9912312345678', employee_name: '김철수', acq_date: '20260301' },
    ];

    const hashA = nonPiiPayloadHash(COMWEL_ACQ_2026, rowsA);
    const hashB = nonPiiPayloadHash(COMWEL_ACQ_2026, rowsB);

    expect(hashA).toBe(hashB);
    expect(hashA).toMatch(/^[0-9a-f]{64}$/);
    expect(hashA).not.toContain('9001011234567');
    expect(hashA).not.toContain('9912312345678');

    const rowsC = [
      { uid: 'u1', resident_no: '9001011234567', employee_name: '박철수', acq_date: '20260301' },
    ];
    const hashC = nonPiiPayloadHash(COMWEL_ACQ_2026, rowsC);
    expect(hashC).not.toBe(hashA);
  });
});
