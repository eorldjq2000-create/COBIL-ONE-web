import { describe, it, expect } from 'vitest';
import {
  buildQmsReport,
  validateRange,
  toKstDateString,
  QMS_PASS_JUDGMENTS,
  QMS_FAIL_JUDGMENTS,
} from './qmsReport';

describe('qmsReport', () => {
  describe('validateRange', () => {
    it('allows valid date range within 366 days', () => {
      expect(validateRange('2026-01-01', '2026-03-31')).toEqual({ valid: true });
      expect(validateRange('2026-01-01', '2026-01-01')).toEqual({ valid: true });
      expect(validateRange('2025-01-01', '2026-01-01')).toEqual({ valid: true });
    });

    it('rejects invalid format or nonexistent date', () => {
      expect(validateRange('invalid', '2026-01-01').valid).toBe(false);
      expect(validateRange('2026-02-30', '2026-03-01').valid).toBe(false);
      expect(validateRange('2026-04-31', '2026-05-01').valid).toBe(false);
    });

    it('rejects from > to', () => {
      const res = validateRange('2026-03-01', '2026-01-01');
      expect(res.valid).toBe(false);
      expect((res as any).error).toContain('시작일은 종료일보다 이전이어야 합니다');
    });

    it('rejects range exceeding 366 days', () => {
      const res = validateRange('2024-01-01', '2025-02-15');
      expect(res.valid).toBe(false);
      expect((res as any).error).toContain('최대 366일');
    });
  });

  describe('buildQmsReport', () => {
    it('handles empty input: passRate is null and all months are zeroed', () => {
      const report = buildQmsReport(
        { inspections: [], ncrs: [], capas: [] },
        { from: '2026-01-01', to: '2026-03-31' }
      );

      expect(report.inspections.total).toBe(0);
      expect(report.inspections.pass).toBe(0);
      expect(report.inspections.fail).toBe(0);
      expect(report.inspections.passRate).toBeNull();
      expect(report.inspections.byType).toEqual({});
      expect(report.inspections.byMonth).toEqual([
        { month: '2026-01', total: 0, fail: 0, defects: 0 },
        { month: '2026-02', total: 0, fail: 0, defects: 0 },
        { month: '2026-03', total: 0, fail: 0, defects: 0 },
      ]);
      expect(report.ncr.open).toBe(0);
      expect(report.capa.open).toBe(0);
      expect(report.capa.verified).toBe(0);
    });

    it('classifies all confirmed judgment constants correctly', () => {
      expect(QMS_PASS_JUDGMENTS).toEqual(['PASS', 'CONDITIONAL_PASS']);
      expect(QMS_FAIL_JUDGMENTS).toEqual(['FAIL']);

      const report = buildQmsReport(
        {
          inspections: [
            { judgment: 'PASS', inspected_at: '2026-01-10T00:00:00Z', inspection_type: 'IQC' },
            { judgment: 'CONDITIONAL_PASS', inspected_at: '2026-01-11T00:00:00Z', inspection_type: 'IQC' },
            { judgment: 'FAIL', inspected_at: '2026-01-12T00:00:00Z', inspection_type: 'IQC' },
          ],
          ncrs: [],
          capas: [],
        },
        { from: '2026-01-01', to: '2026-01-31' }
      );

      expect(report.inspections.total).toBe(3);
      expect(report.inspections.pass).toBe(2);
      expect(report.inspections.fail).toBe(1);
      expect(report.inspections.passRate).toBe(66.7);
    });

    it('prioritizes effective_judgment over judgment', () => {
      const report = buildQmsReport(
        {
          inspections: [
            { judgment: 'FAIL', effective_judgment: 'CONDITIONAL_PASS', inspected_at: '2026-01-05T00:00:00Z' },
            { judgment: 'PASS', effective_judgment: 'FAIL', inspected_at: '2026-01-06T00:00:00Z' },
          ],
          ncrs: [],
          capas: [],
        },
        { from: '2026-01-01', to: '2026-01-31' }
      );

      expect(report.inspections.pass).toBe(1);
      expect(report.inspections.fail).toBe(1);
      expect(report.inspections.passRate).toBe(50.0);
    });

    it('handles month boundaries and KST timezone conversions', () => {
      // 2026-01-31 16:00:00 UTC = 2026-02-01 01:00:00 KST
      expect(toKstDateString('2026-01-31T16:00:00.000Z')).toBe('2026-02-01');

      const report = buildQmsReport(
        {
          inspections: [
            { judgment: 'PASS', inspected_at: '2026-01-31T14:00:00.000Z', defect_count: 0 },
            { judgment: 'FAIL', inspected_at: '2026-01-31T16:00:00.000Z', defect_count: 5 },
          ],
          ncrs: [],
          capas: [],
        },
        { from: '2026-01-01', to: '2026-02-28' }
      );

      expect(report.inspections.byMonth).toEqual([
        { month: '2026-01', total: 1, fail: 0, defects: 0 },
        { month: '2026-02', total: 1, fail: 1, defects: 5 },
      ]);
    });

    it('computes NCR open count correctly', () => {
      const report = buildQmsReport(
        {
          inspections: [],
          ncrs: [
            { stage: 'UNDER_REVIEW' },
            { stage: 'DISPOSITION_IN_PROGRESS' },
            { stage: 'CAPA_ESCALATED' },
            { stage: 'CLOSED' },
          ],
          capas: [],
        },
        { from: '2026-01-01', to: '2026-01-31' }
      );

      expect(report.ncr.byStage).toEqual({
        UNDER_REVIEW: 1,
        DISPOSITION_IN_PROGRESS: 1,
        CAPA_ESCALATED: 1,
        CLOSED: 1,
      });
      expect(report.ncr.open).toBe(3);
    });

    it('computes CAPA open and verified counts correctly', () => {
      const report = buildQmsReport(
        {
          inspections: [],
          ncrs: [],
          capas: [
            { stage: 'ISSUED', effectiveness_verified: false },
            { stage: 'VERIFYING', effectiveness_verified: false },
            { stage: 'CLOSED', effectiveness_verified: false }, // Not fully resolved because not verified
            { stage: 'CLOSED', effectiveness_verified: true },  // Resolved
            { stage: 'IMPLEMENTING', effectiveness_verified: true }, // Open (not CLOSED yet)
          ],
        },
        { from: '2026-01-01', to: '2026-01-31' }
      );

      expect(report.capa.byStage).toEqual({
        ISSUED: 1,
        VERIFYING: 1,
        CLOSED: 2,
        IMPLEMENTING: 1,
      });
      expect(report.capa.verified).toBe(2);
      expect(report.capa.open).toBe(4);
    });

    it('aggregates byType summary', () => {
      const report = buildQmsReport(
        {
          inspections: [
            { inspection_type: 'IQC', judgment: 'PASS' },
            { inspection_type: 'IQC', judgment: 'FAIL' },
            { inspection_type: 'IPQC', judgment: 'PASS' },
            { judgment: 'FAIL' }, // UNKNOWN
          ],
          ncrs: [],
          capas: [],
        },
        { from: '2026-01-01', to: '2026-01-31' }
      );

      expect(report.inspections.byType).toEqual({
        IQC: { total: 2, fail: 1 },
        IPQC: { total: 1, fail: 0 },
        UNKNOWN: { total: 1, fail: 1 },
      });
    });
  });
});
