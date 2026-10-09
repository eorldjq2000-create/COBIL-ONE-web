import { describe, expect, it } from 'vitest';
import {
  HEALTH_ACQUIRE_COLUMNS,
  INDUSTRIAL_ACQUIRE_COLUMNS,
  LOSE_STANDARD_COLUMNS,
  PENSION_ACQUIRE_COLUMNS,
} from '@/lib/hr/insurance/filingColumns';
import { STATEMENT_STANDARD_COLUMNS } from '@/lib/hr/yearEnd/statementColumns';
import {
  assertNoOverlappingForms,
  assertVerifiedHasEvidence,
  FILING_FORMS,
  getFormById,
  listFormsFor,
  pickForm,
} from './index';
import type { FilingColumnSource, FilingFormDef } from './types';

const ALLOWED_SOURCES: FilingColumnSource[] = [
  'EMPLOYEE', 'EVENT', 'PROFILE', 'PAYROLL', 'YEAR_END', 'SUPPLEMENT', 'RRN',
];

describe('신고 서식 정의 무결성 검증 (HF-1)', () => {
  it('9종 서식이 모두 등록되어 있고 id 규칙과 일치한다', () => {
    expect(FILING_FORMS).toHaveLength(9);
    const expectedIds = [
      'COMWEL_ACQ_2026', 'COMWEL_LOSE_2026', 'COMWEL_WAGE_TOTAL_2026', 'COMWEL_DAILY_WORK_2026',
      'NPS_ACQ_2026', 'NPS_LOSE_2026', 'NHIS_ACQ_2026', 'NHIS_LOSE_2026', 'NTS_WITHHOLDING_2026',
    ];
    expect(FILING_FORMS.map((f) => f.id).sort()).toEqual(expectedIds.sort());
    for (const form of FILING_FORMS) {
      expect(form.id.startsWith(form.agency)).toBe(true);
      expect(form.id.endsWith('_2026')).toBe(true);
      expect(form.validFromYear).toBe(2026);
      expect(form.validToYear).toBe(2026);
      expect(form.validFromYear).toBeLessThanOrEqual(form.validToYear);
      expect(form.verified).toBe(false);
      expect(form.source).toBe('INTERNAL_STANDARD');
      expect(form.evidence).toBeUndefined();
    }
  });

  it('열 정의 규칙: key 중복 없음, required source 검증, resident_no 검증', () => {
    for (const form of FILING_FORMS) {
      const keys = form.columns.map((c) => c.key);
      expect(keys.length).toBe(new Set(keys).size);
      for (const col of form.columns) {
        if (col.required) expect(ALLOWED_SOURCES).toContain(col.source);
      }
      const rrnCols = form.columns.filter((c) => c.key === 'resident_no');
      expect(rrnCols).toHaveLength(1);
      expect(rrnCols[0].source).toBe('RRN');
      expect(rrnCols[0].required).toBe(true);
    }
  });

  it('submit_guide는 정확히 3단계이며 빈 문자열이 없다', () => {
    for (const form of FILING_FORMS) {
      expect(form.submit_guide).toHaveLength(3);
      for (const step of form.submit_guide) {
        expect(step.trim().length).toBeGreaterThan(0);
      }
    }
  });

  it('H8 게이트: assertVerifiedHasEvidence 예외 및 통과 검증', () => {
    const base: FilingFormDef = { ...FILING_FORMS[0], verified: true };
    expect(() => assertVerifiedHasEvidence({ ...base, evidence: undefined })).toThrow(/evidence/);
    expect(() => assertVerifiedHasEvidence({
      ...base,
      evidence: { batch_id: 'b1', company_kind: 'SELF', submitted_on: '2026-10-10', agency_result: 'HAD_ERRORS' as any, checked_by: 't' },
    })).toThrow(/agency_result/);
    expect(() => assertVerifiedHasEvidence({
      ...base,
      evidence: { batch_id: 'b1', company_kind: 'OTHER' as any, submitted_on: '2026-10-10', agency_result: 'NO_ERROR', checked_by: 't' },
    })).toThrow(/company_kind/);
    expect(() => assertVerifiedHasEvidence({
      ...base,
      evidence: { batch_id: 'b1', company_kind: 'SELF', submitted_on: '2026-10-10', agency_result: 'NO_ERROR', checked_by: 't' },
    })).not.toThrow();
    expect(() => assertVerifiedHasEvidence({ ...base, verified: false, evidence: undefined })).not.toThrow();
  });

  it('pickForm: 범위 내 정상 반환 및 범위 밖 null 반환', () => {
    expect(pickForm('ACQ', 'NPS', 2026)?.id).toBe('NPS_ACQ_2026');
    expect(pickForm('ACQ', 'NPS', 2025)).toBeNull();
    expect(pickForm('ACQ', 'NPS', 2027)).toBeNull();
    expect(pickForm('WITHHOLDING_STATEMENT', 'NTS', 2026)?.id).toBe('NTS_WITHHOLDING_2026');
  });

  it('중복 연도 범위 충돌 검사', () => {
    const form1 = { ...FILING_FORMS[0], validFromYear: 2026, validToYear: 2028 };
    const form2 = { ...FILING_FORMS[0], id: 'COMWEL_ACQ_2027', validFromYear: 2027, validToYear: 2029 };
    expect(() => assertNoOverlappingForms([form1, form2])).toThrow(/중복/);
    const form3 = { ...FILING_FORMS[0], validFromYear: 2024, validToYear: 2025 };
    expect(() => assertNoOverlappingForms([form3, form1])).not.toThrow();
  });

  it('기존 내부 표준 열 상수와의 일치성 (회귀 0)', () => {
    expect(getFormById('NPS_ACQ_2026')!.columns.map((c) => ({ key: c.key, header: c.header }))).toEqual(
      PENSION_ACQUIRE_COLUMNS.map((c) => ({ key: c.id, header: c.label }))
    );
    expect(getFormById('NHIS_ACQ_2026')!.columns.map((c) => ({ key: c.key, header: c.header }))).toEqual(
      HEALTH_ACQUIRE_COLUMNS.map((c) => ({ key: c.id, header: c.label }))
    );
    expect(getFormById('COMWEL_ACQ_2026')!.columns.map((c) => ({ key: c.key, header: c.header }))).toEqual(
      INDUSTRIAL_ACQUIRE_COLUMNS.map((c) => ({ key: c.id, header: c.label }))
    );
    const loseCols = LOSE_STANDARD_COLUMNS.map((c) => ({ key: c.id, header: c.label }));
    for (const id of ['COMWEL_LOSE_2026', 'NPS_LOSE_2026', 'NHIS_LOSE_2026']) {
      expect(getFormById(id)!.columns.map((c) => ({ key: c.key, header: c.header }))).toEqual(loseCols);
    }
    expect(getFormById('NTS_WITHHOLDING_2026')!.columns.map((c) => ({ key: c.key, header: c.header }))).toEqual(
      STATEMENT_STANDARD_COLUMNS.map((c) => ({ key: c.id, header: c.label }))
    );
  });

  it('getFormById 및 listFormsFor 유틸리티 검증', () => {
    expect(getFormById('UNKNOWN_ID')).toBeNull();
    expect(listFormsFor('ACQ')).toHaveLength(3);
    expect(listFormsFor('LOSE')).toHaveLength(3);
    expect(listFormsFor('WAGE_TOTAL')).toHaveLength(1);
    expect(listFormsFor('DAILY_WORK')).toHaveLength(1);
    expect(listFormsFor('WITHHOLDING_STATEMENT')).toHaveLength(1);
  });
});
