import { describe, it, expect } from 'vitest';
import { parseQmsList, buildDispositionRequest } from './qmsDashboardData';

describe('qmsDashboardData', () => {
  describe('parseQmsList', () => {
    it('returns items array when API response has { success: true, items: [a, b] }', () => {
      const data = { success: true, items: [{ id: '1' }, { id: '2' }] };
      const result = parseQmsList(data);
      expect(result).toHaveLength(2);
      expect(result).toEqual([{ id: '1' }, { id: '2' }]);
    });

    it('returns empty array when given legacy key { inspections: [a] }', () => {
      const data = { inspections: [{ id: 'old-1' }] };
      const result = parseQmsList(data);
      expect(result).toHaveLength(0);
      expect(result).toEqual([]);
    });

    it('returns empty array when given legacy key { ncrs: [a] }', () => {
      const data = { ncrs: [{ id: 'old-ncr-1' }] };
      const result = parseQmsList(data);
      expect(result).toHaveLength(0);
      expect(result).toEqual([]);
    });

    it('returns empty array for null, {}, or non-array items like { items: "x" }', () => {
      expect(parseQmsList(null)).toEqual([]);
      expect(parseQmsList({})).toEqual([]);
      expect(parseQmsList({ items: 'x' })).toEqual([]);
      expect(parseQmsList(undefined)).toEqual([]);
    });
  });

  describe('buildDispositionRequest', () => {
    it('builds correct PATCH request for REWORK disposition_type', () => {
      const req = buildDispositionRequest('ncr-101', 'REWORK', 5, '재작업 진행');
      expect(req.url).toBe('/api/qms/ncrs');
      expect(req.method).toBe('PATCH');
      expect(req.body).toEqual({
        ncrId: 'ncr-101',
        disposition: {
          disposition_type: 'REWORK',
          rework_qty: 5,
          reason: '재작업 진행',
        },
      });
    });

    it('builds correct PATCH request for SCRAP disposition_type', () => {
      const req = buildDispositionRequest('ncr-102', 'SCRAP', 10, '폐기 처분 승인');
      expect(req.url).toBe('/api/qms/ncrs');
      expect(req.method).toBe('PATCH');
      expect(req.body).toEqual({
        ncrId: 'ncr-102',
        disposition: {
          disposition_type: 'SCRAP',
          rework_qty: 10,
          reason: '폐기 처분 승인',
        },
      });
    });

    it('builds correct PATCH request for RETURN disposition_type', () => {
      const req = buildDispositionRequest('ncr-103', 'RETURN', 2, '공급업체 반품');
      expect(req.url).toBe('/api/qms/ncrs');
      expect(req.method).toBe('PATCH');
      expect(req.body).toEqual({
        ncrId: 'ncr-103',
        disposition: {
          disposition_type: 'RETURN',
          rework_qty: 2,
          reason: '공급업체 반품',
        },
      });
    });

    it('normalizes lowercase actions to uppercase disposition_type', () => {
      const req = buildDispositionRequest('ncr-104', 'rework', 1, '소문자 테스트');
      expect(req.body.disposition.disposition_type).toBe('REWORK');
    });
  });
});
