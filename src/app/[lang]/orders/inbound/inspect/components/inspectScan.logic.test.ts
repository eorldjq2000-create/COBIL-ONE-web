import { describe, it, expect } from 'vitest';
import {
  applyScan,
  sanitizeExpectedQty,
  findMatchingLineItemId,
  type InspectScanLine,
} from './inspectScan.logic';

describe('inspectScan.logic — applyScan', () => {
  it('첫 스캔=1: 첫 스캔 시 해당 라인의 good_qty는 1이 되고 counts가 1로 기록된다', () => {
    const lines: InspectScanLine[] = [
      { item_id: 'ITEM-1', item_name: '자재A', expected_qty: 5, good_qty: 0, defect_qty: 0, barcode: '8801' },
    ];
    const counts: Record<string, number> = {};

    const res = applyScan(lines, counts, 'ITEM-1');

    expect(res.status).toBe('OK');
    expect(res.lines[0].good_qty).toBe(1);
    expect(res.counts['ITEM-1']).toBe(1);
    expect(res.matchedIndex).toBe(0);
  });

  it('기대수량과 같은 횟수: 기대수량만큼 스캔하면 good_qty가 기대수량과 일치하고 OK 반환', () => {
    const lines: InspectScanLine[] = [
      { item_id: 'ITEM-1', item_name: '자재A', expected_qty: 3, good_qty: 2, defect_qty: 0, barcode: '8801' },
    ];
    const counts: Record<string, number> = { 'ITEM-1': 2 };

    const res = applyScan(lines, counts, 'ITEM-1');

    expect(res.status).toBe('OK');
    expect(res.lines[0].good_qty).toBe(3);
    expect(res.counts['ITEM-1']).toBe(3);
  });

  it('초과 +1(수량 불변·OVER): 기대수량을 초과하여 추가 스캔 시 OVER 반환 및 수량 불변', () => {
    const lines: InspectScanLine[] = [
      { item_id: 'ITEM-1', item_name: '자재A', expected_qty: 3, good_qty: 3, defect_qty: 0, barcode: '8801' },
    ];
    const counts: Record<string, number> = { 'ITEM-1': 3 };

    const res = applyScan(lines, counts, 'ITEM-1');

    expect(res.status).toBe('OVER');
    expect(res.lines[0].good_qty).toBe(3);
    expect(res.counts['ITEM-1']).toBe(3);
  });

  it('동일 품목 두 라인: 첫 번째 라인이 차면 다음 라인으로 이어서 카운트 및 총 기대수량 초과 시 OVER', () => {
    const lines: InspectScanLine[] = [
      { item_id: 'ITEM-1', item_name: '자재A-1', expected_qty: 2, good_qty: 0, defect_qty: 0 },
      { item_id: 'ITEM-1', item_name: '자재A-2', expected_qty: 2, good_qty: 0, defect_qty: 0 },
    ];

    const s1 = applyScan(lines, {}, 'ITEM-1');
    expect(s1.status).toBe('OK');
    expect(s1.lines[0].good_qty).toBe(1);
    expect(s1.lines[1].good_qty).toBe(0);
    expect(s1.counts['ITEM-1']).toBe(1);

    const s2 = applyScan(s1.lines, s1.counts, 'ITEM-1');
    expect(s2.status).toBe('OK');
    expect(s2.lines[0].good_qty).toBe(2);
    expect(s2.lines[1].good_qty).toBe(0);
    expect(s2.counts['ITEM-1']).toBe(2);

    const s3 = applyScan(s2.lines, s2.counts, 'ITEM-1');
    expect(s3.status).toBe('OK');
    expect(s3.lines[0].good_qty).toBe(2);
    expect(s3.lines[1].good_qty).toBe(1);
    expect(s3.counts['ITEM-1']).toBe(3);

    const s4 = applyScan(s3.lines, s3.counts, 'ITEM-1');
    expect(s4.status).toBe('OK');
    expect(s4.lines[0].good_qty).toBe(2);
    expect(s4.lines[1].good_qty).toBe(2);
    expect(s4.counts['ITEM-1']).toBe(4);

    const s5 = applyScan(s4.lines, s4.counts, 'ITEM-1');
    expect(s5.status).toBe('OVER');
    expect(s5.lines[0].good_qty).toBe(2);
    expect(s5.lines[1].good_qty).toBe(2);
    expect(s5.counts['ITEM-1']).toBe(4);
  });

  it('목록 외 품목: 발주서 목록에 없는 item_id는 NOT_IN_ORDER 반환 및 수량 불변', () => {
    const lines: InspectScanLine[] = [
      { item_id: 'ITEM-1', item_name: '자재A', expected_qty: 5, good_qty: 0, defect_qty: 0 },
    ];

    const res = applyScan(lines, {}, 'UNKNOWN_ITEM');

    expect(res.status).toBe('NOT_IN_ORDER');
    expect(res.lines[0].good_qty).toBe(0);
  });

  it('기대수량 0 라인: 기대수량이 0이면 스캔 시 즉시 OVER 반환', () => {
    const lines: InspectScanLine[] = [
      { item_id: 'ITEM-ZERO', item_name: '0개 품목', expected_qty: 0, good_qty: 0, defect_qty: 0 },
    ];

    const res = applyScan(lines, {}, 'ITEM-ZERO');

    expect(res.status).toBe('OVER');
    expect(res.lines[0].good_qty).toBe(0);
  });

  it('음수/NaN/문자열 수량 라인: 비정상 expected_qty는 0으로 정제되어 OVER 처리', () => {
    expect(sanitizeExpectedQty(-5)).toBe(0);
    expect(sanitizeExpectedQty(NaN)).toBe(0);
    expect(sanitizeExpectedQty('abc')).toBe(0);
    expect(sanitizeExpectedQty('')).toBe(0);

    const lines: InspectScanLine[] = [
      { item_id: 'ITEM-NEG', item_name: '음수', expected_qty: -2, good_qty: 0, defect_qty: 0 },
      { item_id: 'ITEM-NAN', item_name: 'NaN', expected_qty: NaN, good_qty: 0, defect_qty: 0 },
      { item_id: 'ITEM-STR', item_name: '문자', expected_qty: 'invalid' as unknown as number, good_qty: 0, defect_qty: 0 },
    ];

    expect(applyScan(lines, {}, 'ITEM-NEG').status).toBe('OVER');
    expect(applyScan(lines, {}, 'ITEM-NAN').status).toBe('OVER');
    expect(applyScan(lines, {}, 'ITEM-STR').status).toBe('OVER');
  });

  it('빈 라인 배열: lines가 비어있으면 NOT_IN_ORDER 반환', () => {
    const res = applyScan([], {}, 'ITEM-1');
    expect(res.status).toBe('NOT_IN_ORDER');
    expect(res.lines).toEqual([]);
  });

  it('resolvedItemId 빈 문자열: 빈 문자열 또는 공백만 있는 경우 NOT_IN_ORDER 반환', () => {
    const lines: InspectScanLine[] = [
      { item_id: 'ITEM-1', item_name: '자재A', expected_qty: 5, good_qty: 0, defect_qty: 0 },
    ];

    expect(applyScan(lines, {}, '').status).toBe('NOT_IN_ORDER');
    expect(applyScan(lines, {}, '   ').status).toBe('NOT_IN_ORDER');
  });

  it('불변성(입력 배열 미변경): applyScan 실행 후 원본 lines 배열 및 객체가 변조되지 않음', () => {
    const lineObj: InspectScanLine = {
      item_id: 'ITEM-1',
      item_name: '자재A',
      expected_qty: 5,
      good_qty: 1,
      defect_qty: 0,
      barcode: '8801',
    };
    const lines = [lineObj];
    const counts = { 'ITEM-1': 1 };

    const res = applyScan(lines, counts, 'ITEM-1');

    expect(lineObj.good_qty).toBe(1);
    expect(lines[0].good_qty).toBe(1);
    expect(res.lines[0].good_qty).toBe(2);
    expect(res.lines).not.toBe(lines);
    expect(res.lines[0]).not.toBe(lineObj);
  });

  it('findMatchingLineItemId: 바코드 또는 item_id로 일치하는 라인의 item_id를 찾는다', () => {
    const lines: InspectScanLine[] = [
      { item_id: 'ITM-001', expected_qty: 5, good_qty: 0, barcode: '8801234' },
      { item_id: 'ITM-002', expected_qty: 2, good_qty: 0, barcode: '8805678' },
    ];

    expect(findMatchingLineItemId(lines, '8801234')).toBe('ITM-001');
    expect(findMatchingLineItemId(lines, 'ITM-002')).toBe('ITM-002');
    expect(findMatchingLineItemId(lines, '8809999')).toBeNull();
    expect(findMatchingLineItemId(lines, '')).toBeNull();
  });
});
