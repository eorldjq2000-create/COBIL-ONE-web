import { describe, it, expect } from 'vitest';
import {
  filterAndParseDemands,
  extractProductionLines,
  getPrimaryMoldData,
} from './mpsRealData';

describe('mpsRealData 순수 함수 검증', () => {
  it('수주 0건 전달 시 빈 배열 반환 (가짜 수요 미생성)', () => {
    const { validDemands, excludedCount } = filterAndParseDemands([]);
    expect(validDemands).toEqual([]);
    expect(excludedCount).toBe(0);
  });

  it('qty 0·없음·음수 또는 품목코드 없는 행 제외 및 제외 건수 카운트', () => {
    const rawOrders = [
      { id: 'SO-VALID-1', item_code: 'MOT-100', qty: 50, due_date: '2026-10-15' },
      { id: 'SO-VALID-2', product_name: 'PUMP-200', quantity: 30, delivery_date: '2026-10-20' },
      { id: 'SO-INVALID-QTY-ZERO', item_code: 'VAL-01', qty: 0 },
      { id: 'SO-INVALID-QTY-NEG', item_code: 'VAL-02', qty: -10 },
      { id: 'SO-INVALID-NO-QTY', item_code: 'VAL-03' },
      { id: 'SO-INVALID-NO-ITEM', qty: 100 },
      { id: 'SO-INVALID-EMPTY-ITEM', item_code: '   ', qty: 100 },
    ];

    const { validDemands, excludedCount } = filterAndParseDemands(rawOrders);
    expect(validDemands).toHaveLength(2);
    expect(validDemands[0].order_id).toBe('SO-VALID-1');
    expect(validDemands[0].item_code).toBe('MOT-100');
    expect(validDemands[0].qty).toBe(50);
    expect(validDemands[1].order_id).toBe('SO-VALID-2');
    expect(validDemands[1].item_code).toBe('PUMP-200');
    expect(validDemands[1].qty).toBe(30);

    expect(excludedCount).toBe(5);
  });

  it('설비에 hourly_output_qty 없거나 0 이하이면 라인 빈 배열 반환', () => {
    expect(extractProductionLines([])).toEqual([]);
    expect(extractProductionLines([
      { id: 'EQ-1', name: '선반기' },
      { id: 'EQ-2', name: '밀링기', hourly_output_qty: 0 },
      { id: 'EQ-3', name: '세척기', hourly_output_qty: -5 },
    ])).toEqual([]);
  });

  it('설비에 hourly_output_qty가 있으면 라인 생성 및 max_hours 기본값 8 적용', () => {
    const equipments = [
      { id: 'EQ-1', name: '메인 가공기', hourly_output_qty: 50 },
      { id: 'EQ-2', equipment_name: '조립 라인', hourly_output_qty: 30, max_hours_per_day: 16 },
    ];

    const lines = extractProductionLines(equipments);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toEqual({
      line_id: 'EQ-1',
      line_name: '메인 가공기',
      max_hours_per_day: 8,
      hourly_output_qty: 50,
    });
    expect(lines[1]).toEqual({
      line_id: 'EQ-2',
      line_name: '조립 라인',
      max_hours_per_day: 16,
      hourly_output_qty: 30,
    });
  });

  it('금형 타발수: 설비 없거나 max_shots 없으면 null 반환 (435000 폴백 삭제)', () => {
    expect(getPrimaryMoldData([])).toBeNull();
    expect(getPrimaryMoldData([{ id: 'EQ-1', name: '일반 설비' }])).toBeNull();
    expect(getPrimaryMoldData([{ id: 'EQ-2', name: '일반 설비', current_shots: 100 }])).toBeNull();

    const mold = getPrimaryMoldData([
      { id: 'EQ-MOLD-99', name: '프레스 금형 A', current_shots: 12000, max_shots: 50000 },
    ]);
    expect(mold).toEqual({
      equipmentId: 'EQ-MOLD-99',
      equipmentName: '프레스 금형 A',
      currentShots: 12000,
      maxShots: 50000,
    });
  });

  it('SO-2026-001, PART-ITEM, 435000 문자열 및 숫자가 결과 어디에도 없음', () => {
    const parsedEmpty = filterAndParseDemands([]);
    const linesEmpty = extractProductionLines([]);
    const moldEmpty = getPrimaryMoldData([]);

    const combinedStr = JSON.stringify({ parsedEmpty, linesEmpty, moldEmpty });
    expect(combinedStr).not.toContain('SO-2026-001');
    expect(combinedStr).not.toContain('PART-ITEM');
    expect(combinedStr).not.toContain('435000');
    expect(combinedStr).not.toContain('500000');
  });
});
