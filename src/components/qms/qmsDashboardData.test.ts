import { describe, it, expect } from 'vitest';
import {
  parseQmsList,
  buildDispositionRequest,
  buildInspectionRequest,
  buildReleaseHoldRequest,
} from './qmsDashboardData';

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
      expect(req.url).toBe('/api/v2/r/nonconformances');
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
      expect(req.url).toBe('/api/v2/r/nonconformances');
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
      expect(req.url).toBe('/api/v2/r/nonconformances');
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

  describe('buildInspectionRequest', () => {
    it('builds valid POST request with mandatory lot_size as positive integer', () => {
      const req = buildInspectionRequest({
        inspection_type: 'INCOMING',
        item_code: 'MAT-STEEL-01',
        item_name: '고장력 강판',
        lot_number: 'LOT-2026-001',
        lot_size: 500,
        sample_size: 80,
        defect_count: 1,
        notes: '외관 검사 양호',
      });

      expect(req.url).toBe('/api/v2/r/quality-inspections');
      expect(req.method).toBe('POST');
      expect(req.body).toEqual({
        inspection_type: 'INCOMING',
        item: {
          matCode: 'MAT-STEEL-01',
          itemName: '고장력 강판',
        },
        lot: {
          lot_number: 'LOT-2026-001',
        },
        lot_size: 500,
        sample_size: 80,
        defect_count: 1,
        notes: '외관 검사 양호',
      });
    });

    it('converts string lot_size to positive integer', () => {
      const req = buildInspectionRequest({
        item_code: 'MAT-002',
        lot_size: '250',
      });
      expect(req.body.lot_size).toBe(250);
      expect(req.body.item.itemName).toBe('MAT-002');
      expect(req.body.lot.lot_number).toBe('LOT-DEFAULT');
    });

    it('throws error when lot_size is missing, 0, negative, or not integer', () => {
      expect(() =>
        buildInspectionRequest({ item_code: 'MAT-001', lot_size: 0 })
      ).toThrow('로트 크기(lot_size)는 1 이상의 정수여야 합니다.');

      expect(() =>
        buildInspectionRequest({ item_code: 'MAT-001', lot_size: -10 })
      ).toThrow('로트 크기(lot_size)는 1 이상의 정수여야 합니다.');

      expect(() =>
        buildInspectionRequest({ item_code: 'MAT-001', lot_size: 15.5 })
      ).toThrow('로트 크기(lot_size)는 1 이상의 정수여야 합니다.');

      expect(() =>
        buildInspectionRequest({ item_code: 'MAT-001', lot_size: '' })
      ).toThrow('로트 크기(lot_size)는 1 이상의 정수여야 합니다.');
    });
  });

  describe('buildReleaseHoldRequest', () => {
    it('builds valid POST request with lot_id and hold_id', () => {
      const req = buildReleaseHoldRequest('LOT-999', 'hold-doc-123');
      expect(req.url).toBe('/api/v2/r/quality-holds');
      expect(req.method).toBe('POST');
      expect(req.body).toEqual({
        lot_id: 'LOT-999',
        hold_id: 'hold-doc-123',
        action: 'RELEASE',
      });
    });

    it('throws error when lot_id or hold_id is missing', () => {
      expect(() => buildReleaseHoldRequest('', 'hold-123')).toThrow(
        'lot_id와 hold_id는 필수 항목입니다.'
      );
      expect(() => buildReleaseHoldRequest('LOT-1', '')).toThrow(
        'lot_id와 hold_id는 필수 항목입니다.'
      );
    });
  });
});
