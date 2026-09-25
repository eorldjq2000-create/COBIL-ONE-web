import { describe, it, expect } from 'vitest';
import ExcelJS from 'exceljs';
import {
  parseShadowTrackerWorksheet,
  reconcileShadowTracker,
  ErpComparisonItem,
  ShadowTrackerRow
} from './shadowTrackerParser';

describe('shadowTrackerParser', () => {
  it('parses English headers correctly', () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    ws.addRow(['order_number', 'item_code', 'item_name', 'actual_qty']);
    ws.addRow(['ORD-001', 'ITEM-A', 'Product Alpha', 100]);
    ws.addRow(['ORD-002', 'ITEM-B', 'Product Beta', 50]);

    const result = parseShadowTrackerWorksheet(ws);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]).toEqual({
      order_number: 'ORD-001',
      work_order: 'ORD-001',
      item_code: 'ITEM-A',
      item_name: 'Product Alpha',
      actual_qty: 100,
      row_number: 2
    });
    expect(result.skippedRowNumbers).toEqual([]);
  });

  it('parses Korean headers correctly', () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    ws.addRow(['작업지시번호', '품목코드', '품목명', '실적수량']);
    ws.addRow(['WO-2026-01', 'MAT-10', '철제 프레임', '75']);

    const result = parseShadowTrackerWorksheet(ws);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].order_number).toBe('WO-2026-01');
    expect(result.rows[0].item_code).toBe('MAT-10');
    expect(result.rows[0].item_name).toBe('철제 프레임');
    expect(result.rows[0].actual_qty).toBe(75);
    expect(result.skippedRowNumbers).toEqual([]);
  });

  it('skips rows with non-numeric quantity and records row numbers', () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Sheet1');
    ws.addRow(['order_number', 'item_code', 'actual_qty']);
    ws.addRow(['ORD-OK', 'ITEM-1', 10]);
    ws.addRow(['ORD-ERR-1', 'ITEM-2', '백개']);
    ws.addRow(['ORD-ERR-2', 'ITEM-3', 'invalid_qty']);

    const result = parseShadowTrackerWorksheet(ws);
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0].order_number).toBe('ORD-OK');
    expect(result.skippedRowNumbers).toEqual([3, 4]);
  });

  it('returns empty array when sheet is empty', () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Empty');
    const result = parseShadowTrackerWorksheet(ws);
    expect(result.rows).toEqual([]);
    expect(result.skippedRowNumbers).toEqual([]);
  });
});

describe('reconcileShadowTracker', () => {
  it('classifies items into all 4 categories: MATCH, QTY_MISMATCH, ERP_ONLY, SHADOW_ONLY', () => {
    const erpOrders: ErpComparisonItem[] = [
      { processId: 'PRC-001', order_number: 'ORD-001', item_code: 'ITM-A', item_name: 'Item A', quantity: 100, worker: '홍길동' },
      { processId: 'PRC-002', order_number: 'ORD-002', item_code: 'ITM-B', item_name: 'Item B', quantity: 50, worker: '김철수' },
      { processId: 'PRC-003', order_number: 'ORD-003', item_code: 'ITM-C', item_name: 'Item C', quantity: 30, worker: '이영희' },
      { processId: 'PRC-004', order_number: 'ORD-004', item_code: 'ITM-D', item_name: 'Item D', quantity: 200, worker: '박지성' }
    ];

    const shadowRows: ShadowTrackerRow[] = [
      { order_number: 'ORD-001', item_code: 'ITM-A', actual_qty: 100, row_number: 2 }, // MATCH
      { order_number: 'ORD-002', item_code: 'ITM-B', actual_qty: 45, row_number: 3 },  // QTY_MISMATCH
      { item_code: 'ITM-C', actual_qty: 30, row_number: 4 },                           // MATCH (matched by item_code)
      { order_number: 'ORD-999', item_code: 'ITM-Z', actual_qty: 15, row_number: 5 }   // SHADOW_ONLY
      // ORD-004 in ERP is not in shadowRows -> ERP_ONLY
    ];

    const result = reconcileShadowTracker(erpOrders, shadowRows);

    expect(result.matchedCount).toBe(2);
    expect(result.qtyMismatchCount).toBe(1);
    expect(result.shadowOnlyCount).toBe(1);
    expect(result.erpOnlyCount).toBe(1);

    const matchItem = result.items.find(i => i.processId === 'PRC-001');
    expect(matchItem?.matchStatus).toBe('MATCH');
    expect(matchItem?.shadowQty).toBe(100);
    expect(matchItem?.erpQty).toBe(100);

    const mismatchItem = result.items.find(i => i.processId === 'PRC-002');
    expect(mismatchItem?.matchStatus).toBe('QTY_MISMATCH');
    expect(mismatchItem?.shadowQty).toBe(45);
    expect(mismatchItem?.erpQty).toBe(50);

    const shadowOnlyItem = result.items.find(i => i.processId === 'ORD-999');
    expect(shadowOnlyItem?.matchStatus).toBe('SHADOW_ONLY');
    expect(shadowOnlyItem?.shadowQty).toBe(15);
    expect(shadowOnlyItem?.erpQty).toBeUndefined();

    const erpOnlyItem = result.items.find(i => i.processId === 'PRC-004');
    expect(erpOnlyItem?.matchStatus).toBe('ERP_ONLY');
    expect(erpOnlyItem?.shadowQty).toBeUndefined();
    expect(erpOnlyItem?.erpQty).toBe(200);
  });
});
