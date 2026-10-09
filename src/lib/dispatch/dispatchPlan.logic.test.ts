import { describe, it, expect } from 'vitest';
import {
  computeStopWeight,
  filterUnassigned,
  nextSheetNo,
  planSheetSave,
  summarizeItems,
} from './dispatchPlan.logic';

describe('dispatchPlan.logic', () => {
  describe('computeStopWeight', () => {
    it('무게 모르는 품목·0·소수 단위 무게를 정확히 집계한다', () => {
      const items = [
        { item_id: 'ITEM-1', qty: 2 }, // 2.5 * 2 = 5.0
        { item_id: 'ITEM-2', qty: 3 }, // 0 * 3 = 0
        { item_id: 'ITEM-3', qty: 1 }, // unknown
        { item_id: 'ITEM-4', qty: 4 }, // 1.25 * 4 = 5.0
      ];
      const itemDocs = {
        'ITEM-1': { unit_weight_kg: 2.5 },
        'ITEM-2': { unit_weight_kg: 0 },
        'ITEM-3': { unit_weight_kg: null },
        'ITEM-4': { unit_weight_kg: 1.25 },
      };

      const res = computeStopWeight(items, itemDocs);
      expect(res.weight_kg).toBe(10);
      expect(res.unknown_count).toBe(1);
    });

    it('빈 목록 또는 품목 정보 누락 시 기본값을 반환한다', () => {
      expect(computeStopWeight([])).toEqual({ weight_kg: 0, unknown_count: 0 });
      expect(computeStopWeight([{ item_id: 'X', qty: 2 }])).toEqual({ weight_kg: 0, unknown_count: 1 });
    });
  });

  describe('filterUnassigned', () => {
    it('필터 3조건(!dispatch_sheet_id, delivery_method !== PARCEL, !tracking_number)을 만족하는 출하만 남긴다', () => {
      const shipments = [
        { id: 'S1', dispatch_sheet_id: null, delivery_method: 'OWN', tracking_number: null }, // 통과
        { id: 'S2', dispatch_sheet_id: 'DS-1', delivery_method: 'OWN', tracking_number: null }, // 배차됨
        { id: 'S3', dispatch_sheet_id: null, delivery_method: 'PARCEL', tracking_number: null }, // 택배 방식
        { id: 'S4', dispatch_sheet_id: null, delivery_method: 'OWN', tracking_number: '123456' }, // 송장 있음
        { id: 'S5', dispatch_sheet_id: undefined, delivery_method: null, tracking_number: undefined }, // 통과
      ];

      const res = filterUnassigned(shipments);
      expect(res.map((s) => s.id)).toEqual(['S1', 'S5']);
    });
  });

  describe('nextSheetNo', () => {
    it('sheet_no 01·10·99 포맷팅을 지원한다', () => {
      expect(nextSheetNo('2026-10-10', 1)).toBe('DS-20261010-01');
      expect(nextSheetNo('2026-10-10', 10)).toBe('DS-20261010-10');
      expect(nextSheetNo('2026-10-10', 99)).toBe('DS-20261010-99');
    });
  });

  describe('summarizeItems', () => {
    it('단일 품목과 다중 품목 요약 문자열을 생성한다', () => {
      expect(summarizeItems([{ item_name: '상품A' }])).toBe('상품A');
      expect(summarizeItems([{ item_name: '상품A' }, { item_name: '상품B' }])).toBe('상품A 외 1건');
      expect(summarizeItems([])).toBe('');
    });
  });

  describe('planSheetSave', () => {
    it('정차 61개 초과 시 400 에러를 던진다', () => {
      const stops = Array.from({ length: 61 }, (_, i) => ({ shipment_id: `S-${i}` }));
      expect(() => planSheetSave({ status: 'DRAFT' }, [], stops)).toThrow();
    });

    it('동일한 출하 중복 등록 시 400 에러를 던진다', () => {
      const stops = [{ shipment_id: 'S-1' }, { shipment_id: 'S-1' }];
      expect(() => planSheetSave({ status: 'DRAFT' }, [], stops)).toThrow();
    });

    it('RELEASED 배차표의 DONE 정차 이동을 거부한다', () => {
      const prevStops = [
        { seq: 1, shipment_id: 'S-1', status: 'DONE' },
        { seq: 2, shipment_id: 'S-2', status: 'PENDING' },
      ];
      // 순서를 바꾸려 시도 (S-2를 첫 번째로)
      const nextStops = [{ shipment_id: 'S-2' }, { shipment_id: 'S-1' }];
      expect(() => planSheetSave({ status: 'RELEASED' }, prevStops, nextStops)).toThrow(
        /완료 또는 실패 정차는 위치를 변경하거나 제거할 수 없습니다/
      );
    });

    it('RELEASED 배차표에서 PENDING 정차 빼기를 허용한다', () => {
      const prevStops = [
        { seq: 1, shipment_id: 'S-1', status: 'DONE' },
        { seq: 2, shipment_id: 'S-2', status: 'PENDING' },
      ];
      // PENDING 정차인 S-2만 제거
      const nextStops = [{ shipment_id: 'S-1' }];
      const res = planSheetSave({ status: 'RELEASED' }, prevStops, nextStops);
      expect(res.stops).toHaveLength(1);
      expect(res.stops[0].shipment_id).toBe('S-1');
      expect(res.removedShipmentIds).toEqual(['S-2']);
    });

    it('차량 적재 한도 초과 시 OVERLOAD 경고를 생성한다', () => {
      const sheet = {
        status: 'DRAFT',
        vehicle_snapshot: { max_load_kg: 1000 },
      };
      const stops = [
        { shipment_id: 'S-1', weight_kg: 600, weight_unknown_count: 0 },
        { shipment_id: 'S-2', weight_kg: 500, weight_unknown_count: 1 },
      ];
      const res = planSheetSave(sheet, [], stops);
      expect(res.total_weight_kg).toBe(1100);
      expect(res.unknown_count).toBe(1);
      expect(res.warnings).toContain('OVERLOAD');
    });
  });
});
