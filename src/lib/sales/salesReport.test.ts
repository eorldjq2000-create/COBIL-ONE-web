import { describe, expect, it } from 'vitest';
import { buildSalesReport, validateRange } from './salesReport';
import { normalizeSalesOrder } from './salesAggregation';

describe('salesReport (pure functions)', () => {
  describe('validateRange', () => {
    it('유효한 범위 통과', () => {
      expect(validateRange('2026-01-01', '2026-01-31')).toEqual({ valid: true });
      expect(validateRange('2026-01-01', '2026-01-01')).toEqual({ valid: true });
    });

    it('존재하지 않는 날짜(2026-02-30) 에러', () => {
      const res = validateRange('2026-02-30', '2026-03-10');
      expect(res.valid).toBe(false);
      expect(res.code).toBe('INVALID_DATE');
    });

    it('역순(시작일 > 종료일) 에러', () => {
      const res = validateRange('2026-03-01', '2026-02-01');
      expect(res.valid).toBe(false);
      expect(res.code).toBe('START_AFTER_END');
    });

    it('367일 초과 에러', () => {
      const res = validateRange('2025-01-01', '2026-01-02');
      expect(res.valid).toBe(false);
      expect(res.code).toBe('RANGE_EXCEEDED');
    });

    it('형식 오류 에러', () => {
      expect(validateRange('2026-1-1', '2026-01-10').valid).toBe(false);
      expect(validateRange('', '2026-01-10').valid).toBe(false);
    });
  });

  describe('buildSalesReport', () => {
    it('빈 입력 → 기간 내 모든 달 0, total 0', () => {
      const res = buildSalesReport([], { from: '2026-01-01', to: '2026-03-15' });
      expect(res.byMonth).toEqual([
        { month: '2026-01', amount: 0, count: 0 },
        { month: '2026-02', amount: 0, count: 0 },
        { month: '2026-03', amount: 0, count: 0 },
      ]);
      expect(res.topClients).toEqual([]);
      expect(res.statusCounts).toEqual({});
      expect(res.total).toEqual({ amount: 0, count: 0 });
    });

    it('월 경계(1/31·2/1) 및 연 경계(12/31·1/1) 분배', () => {
      const orders = [
        { ...normalizeSalesOrder({ client: 'A', amount: 100, status: 'APPROVED' }), kstDate: '2025-12-31' },
        { ...normalizeSalesOrder({ client: 'B', amount: 200, status: 'APPROVED' }), kstDate: '2026-01-01' },
        { ...normalizeSalesOrder({ client: 'C', amount: 300, status: 'APPROVED' }), kstDate: '2026-01-31' },
        { ...normalizeSalesOrder({ client: 'D', amount: 400, status: 'APPROVED' }), kstDate: '2026-02-01' },
      ];
      const res = buildSalesReport(orders, { from: '2025-12-01', to: '2026-02-28' });
      expect(res.byMonth).toEqual([
        { month: '2025-12', amount: 100, count: 1 },
        { month: '2026-01', amount: 500, count: 2 },
        { month: '2026-02', amount: 400, count: 1 },
      ]);
      expect(res.total).toEqual({ amount: 1000, count: 4 });
    });

    it('취소/반려 제외(normalizeSalesOrder 단계 반영)', () => {
      const orders = [
        { ...normalizeSalesOrder({ client: 'A', amount: 1000, status: 'CANCELLED' }), kstDate: '2026-01-05' },
        { ...normalizeSalesOrder({ client: 'B', amount: 2000, status: 'REJECTED' }), kstDate: '2026-01-06' },
        { ...normalizeSalesOrder({ client: 'C', amount: 3000, status: 'APPROVED' }), kstDate: '2026-01-07' },
      ];
      const res = buildSalesReport(orders, { from: '2026-01-01', to: '2026-01-31' });
      expect(res.total).toEqual({ amount: 3000, count: 1 });
      expect(res.topClients).toEqual([{ name: 'C', amount: 3000, count: 1 }]);
      expect(res.statusCounts).toEqual({
        CANCELLED: 1,
        REJECTED: 1,
        APPROVED: 1,
      });
    });

    it('상위 20 정렬 및 동점 이름순 정렬', () => {
      const rawOrders = [];
      for (let i = 1; i <= 25; i++) {
        rawOrders.push({
          ...normalizeSalesOrder({
            client: `Client_${String(i).padStart(2, '0')}`,
            amount: i * 100,
            status: 'APPROVED',
          }),
          kstDate: '2026-01-10',
        });
      }
      rawOrders.push({
        ...normalizeSalesOrder({ client: 'AAA', amount: 2500, status: 'APPROVED' }),
        kstDate: '2026-01-10',
      });

      const res = buildSalesReport(rawOrders, { from: '2026-01-01', to: '2026-01-31' });
      expect(res.topClients.length).toBe(20);
      expect(res.topClients[0]).toEqual({ name: 'AAA', amount: 2500, count: 1 });
      expect(res.topClients[1]).toEqual({ name: 'Client_25', amount: 2500, count: 1 });
    });

    it('상태별 건수 집계', () => {
      const orders = [
        { ...normalizeSalesOrder({ client: 'A', amount: 100, status: 'PENDING' }), kstDate: '2026-01-01' },
        { ...normalizeSalesOrder({ client: 'B', amount: 100, status: 'PENDING' }), kstDate: '2026-01-02' },
        { ...normalizeSalesOrder({ client: 'C', amount: 100, status: 'APPROVED' }), kstDate: '2026-01-03' },
        { ...normalizeSalesOrder({ client: 'D', amount: 100, status: 'CANCELED' }), kstDate: '2026-01-04' },
      ];
      const res = buildSalesReport(orders, { from: '2026-01-01', to: '2026-01-31' });
      expect(res.statusCounts).toEqual({
        PENDING: 2,
        APPROVED: 1,
        CANCELED: 1,
      });
    });

    it('overflow throw (Number.isSafeInteger 검증)', () => {
      const orders = [
        { ...normalizeSalesOrder({ client: 'A', amount: Number.MAX_SAFE_INTEGER, status: 'APPROVED' }), kstDate: '2026-01-01' },
        { ...normalizeSalesOrder({ client: 'B', amount: 100, status: 'APPROVED' }), kstDate: '2026-01-02' },
      ];
      expect(() => buildSalesReport(orders, { from: '2026-01-01', to: '2026-01-31' })).toThrow();
    });
  });
});
