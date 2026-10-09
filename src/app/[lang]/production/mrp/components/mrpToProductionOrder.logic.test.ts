import { describe, it, expect } from 'vitest';
import {
  bomMaterialsToItems,
  buildProductionOrderPayload,
} from './mrpToProductionOrder.logic';
import { ProductionOrderPayloadSchema } from '@/validators/scm.schema';

describe('mrpToProductionOrder.logic', () => {
  describe('bomMaterialsToItems', () => {
    it('정상 매핑: BOM 자재를 생산지시 소요자재 규격으로 매핑한다', () => {
      const raw = [
        { name: '자재 A', qty: 2, sku_code: 'SKU-A' },
        { name: '자재 B', qty: 5, sku_code: 'SKU-B' },
      ];
      const result = bomMaterialsToItems(raw);
      expect(result.invalid).toEqual([]);
      expect(result.items).toEqual([
        { raw_material_id: 'SKU-A', raw_material_name: '자재 A', required_quantity: 2, sku_code: 'SKU-A' },
        { raw_material_id: 'SKU-B', raw_material_name: '자재 B', required_quantity: 5, sku_code: 'SKU-B' },
      ]);
    });

    it('소수 qty → invalid: 정수가 아닌 소수 수량은 invalid 목록으로 분리한다', () => {
      const raw = [
        { name: '정상 자재', qty: 3, sku_code: 'SKU-NORM' },
        { name: '소수 자재', qty: 1.5, sku_code: 'SKU-DEC' },
        { name: '0 수량 자재', qty: 0, sku_code: 'SKU-ZERO' },
        { name: '음수 자재', qty: -2, sku_code: 'SKU-NEG' },
        { name: 'NaN 자재', qty: 'invalid-number', sku_code: 'SKU-NAN' },
      ];
      const result = bomMaterialsToItems(raw);
      expect(result.items).toHaveLength(1);
      expect(result.items[0].raw_material_name).toBe('정상 자재');
      expect(result.invalid).toEqual(['소수 자재', '0 수량 자재', '음수 자재', 'NaN 자재']);
    });

    it('문자열 숫자 "3" → 3: 문자열 형태의 정수는 숫자로 올바르게 변환한다', () => {
      const raw = [{ name: '자재 C', qty: '3', sku_code: 'SKU-C' }];
      const result = bomMaterialsToItems(raw);
      expect(result.invalid).toEqual([]);
      expect(result.items).toEqual([
        { raw_material_id: 'SKU-C', raw_material_name: '자재 C', required_quantity: 3, sku_code: 'SKU-C' },
      ]);
    });

    it('빈 materials → 빈 items: 빈 배열이나 null/undefined 입력 시 빈 결과를 반환한다', () => {
      expect(bomMaterialsToItems([])).toEqual({ items: [], invalid: [] });
      expect(bomMaterialsToItems(null as any)).toEqual({ items: [], invalid: [] });
      expect(bomMaterialsToItems(undefined as any)).toEqual({ items: [], invalid: [] });
    });
  });

  describe('buildProductionOrderPayload', () => {
    const baseParams = {
      idempotencyKey: '123e4567-e89b-12d3-a456-426614174000',
      bomId: 'BOM-100',
      productName: '표준 완제품',
      branchId: 'HQ',
      quantity: 10,
      dueDate: '2026-10-25',
    };

    it('quantity 0·1.5 throw: 수량이 0 이하이거나 소수이면 예외를 던진다', () => {
      expect(() => buildProductionOrderPayload({ ...baseParams, quantity: 0 })).toThrow('생산 수량');
      expect(() => buildProductionOrderPayload({ ...baseParams, quantity: 1.5 })).toThrow('생산 수량');
      expect(() => buildProductionOrderPayload({ ...baseParams, quantity: -10 })).toThrow('생산 수량');
      expect(() => buildProductionOrderPayload({ ...baseParams, quantity: NaN })).toThrow('생산 수량');
    });

    it('날짜 형식 throw: dueDate가 YYYY-MM-DD 형식이 아니면 예외를 던진다', () => {
      expect(() => buildProductionOrderPayload({ ...baseParams, dueDate: '2026/10/25' })).toThrow('YYYY-MM-DD');
      expect(() => buildProductionOrderPayload({ ...baseParams, dueDate: '20261025' })).toThrow('YYYY-MM-DD');
      expect(() => buildProductionOrderPayload({ ...baseParams, dueDate: '2026-1-1' })).toThrow('YYYY-MM-DD');
      expect(() => buildProductionOrderPayload({ ...baseParams, dueDate: 'invalid' })).toThrow('YYYY-MM-DD');
    });

    it('결과 필드가 스키마 키와 정확히 일치한다', () => {
      const payload = buildProductionOrderPayload({
        ...baseParams,
        items: [
          { raw_material_id: 'MAT-1', raw_material_name: '자재 1', required_quantity: 4, sku_code: 'MAT-1' },
          { raw_material_id: null, raw_material_name: '자재 2', required_quantity: 1, sku_code: null },
        ],
      });

      // Zod 스키마 검증 통과 확인
      const parseResult = ProductionOrderPayloadSchema.safeParse(payload);
      expect(parseResult.success).toBe(true);

      // 키 목록이 스키마와 정확히 일치하는지 확인
      const expectedKeys = [
        'bom_items',
        'branch_id',
        'due_date',
        'idempotency_key',
        'product_id',
        'product_name',
        'quantity',
      ].sort();
      expect(Object.keys(payload).sort()).toEqual(expectedKeys);
    });
  });
});
