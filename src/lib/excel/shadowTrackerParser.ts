import type { Worksheet } from 'exceljs';
import { worksheetToJson } from './exceljsRead';

export interface ShadowTrackerRow {
  order_number?: string;
  work_order?: string;
  item_code?: string;
  item_name?: string;
  actual_qty: number;
  row_number?: number;
}

export interface ShadowTrackerParseResult {
  rows: ShadowTrackerRow[];
  skippedRowNumbers: number[];
}

export type MatchStatus = 'MATCH' | 'QTY_MISMATCH' | 'ERP_ONLY' | 'SHADOW_ONLY';

export interface ShadowTrackerComparisonItem {
  processId: string;
  item_code?: string;
  item_name?: string;
  worker?: string;
  shadowQty?: number;
  erpQty?: number;
  matchStatus: MatchStatus;
}

export interface ShadowTrackerComparisonResult {
  items: ShadowTrackerComparisonItem[];
  matchedCount: number;
  qtyMismatchCount: number;
  erpOnlyCount: number;
  shadowOnlyCount: number;
}

export interface ErpComparisonItem {
  processId: string;
  order_number?: string;
  item_code?: string;
  item_name?: string;
  quantity: number;
  worker?: string;
  status?: string;
}

const ORDER_KEYS = ['order_number', 'ordernumber', 'work_order', 'workorder', 'order_no', 'orderno', 'processid', 'process_id', '작업지시번호', '지시번호', '공정번호', '주문번호'];
const ITEM_CODE_KEYS = ['item_code', 'itemcode', 'code', 'productid', 'product_code', '품목코드', '자재코드', '제품코드'];
const ITEM_NAME_KEYS = ['item_name', 'itemname', 'name', 'productname', 'product_name', '품목명', '품명', '제품명'];
const QTY_KEYS = ['actual_qty', 'actualqty', 'qty', 'quantity', 'actual_quantity', 'actualquantity', '실적수량', '생산수량', '수량', '실적'];

function findVal(row: Record<string, any>, targetKeys: string[]): any {
  for (const [k, v] of Object.entries(row)) {
    if (v === undefined || v === null || v === '') continue;
    const norm = k.toLowerCase().replace(/[\s_-]/g, '');
    if (targetKeys.includes(norm) || targetKeys.includes(k.trim())) return v;
  }
  return undefined;
}

export function parseShadowTrackerRows(rawRows: Record<string, any>[], startRow = 2): ShadowTrackerParseResult {
  const rows: ShadowTrackerRow[] = [];
  const skippedRowNumbers: number[] = [];

  for (let i = 0; i < rawRows.length; i++) {
    const rawRow = rawRows[i];
    const rowNumber = startRow + i;
    if (!Object.values(rawRow).some(v => v !== undefined && v !== null && v !== '')) continue;

    const rawOrder = findVal(rawRow, ORDER_KEYS);
    const rawCode = findVal(rawRow, ITEM_CODE_KEYS);
    const rawName = findVal(rawRow, ITEM_NAME_KEYS);
    const rawQty = findVal(rawRow, QTY_KEYS);

    let parsedQty: number | undefined;
    if (typeof rawQty === 'number' && !isNaN(rawQty)) parsedQty = rawQty;
    else if (typeof rawQty === 'string' && rawQty.trim() !== '') {
      const num = Number(rawQty.trim().replace(/,/g, ''));
      if (!isNaN(num)) parsedQty = num;
    }

    if (parsedQty === undefined || (rawOrder === undefined && rawCode === undefined && rawName === undefined)) {
      skippedRowNumbers.push(rowNumber);
      continue;
    }

    const orderStr = rawOrder !== undefined ? String(rawOrder).trim() : undefined;
    rows.push({
      order_number: orderStr,
      work_order: orderStr,
      item_code: rawCode !== undefined ? String(rawCode).trim() : undefined,
      item_name: rawName !== undefined ? String(rawName).trim() : undefined,
      actual_qty: parsedQty,
      row_number: rowNumber,
    });
  }

  return { rows, skippedRowNumbers };
}

export function parseShadowTrackerWorksheet(worksheet: Worksheet): ShadowTrackerParseResult {
  if (!worksheet || !worksheet.rowCount) return { rows: [], skippedRowNumbers: [] };
  const rawRows = worksheetToJson<Record<string, any>>(worksheet, { includeEmptyRows: true });
  return parseShadowTrackerRows(rawRows, 2);
}

export function reconcileShadowTracker(erpOrders: ErpComparisonItem[], shadowRows: ShadowTrackerRow[]): ShadowTrackerComparisonResult {
  const items: ShadowTrackerComparisonItem[] = [];
  const matchedErpIndices = new Set<number>();

  for (let sIdx = 0; sIdx < shadowRows.length; sIdx++) {
    const shadow = shadowRows[sIdx];
    const sOrder = (shadow.order_number || shadow.work_order || '').trim().toLowerCase();
    const sCode = (shadow.item_code || '').trim().toLowerCase();
    const sName = (shadow.item_name || '').trim().toLowerCase();

    let matchedIdx = -1;
    if (sOrder) {
      matchedIdx = erpOrders.findIndex((erp, idx) => !matchedErpIndices.has(idx) && (erp.order_number || erp.processId || '').trim().toLowerCase() === sOrder);
    }
    if (matchedIdx === -1 && sCode) {
      matchedIdx = erpOrders.findIndex((erp, idx) => !matchedErpIndices.has(idx) && (erp.item_code || '').trim().toLowerCase() === sCode);
    }
    if (matchedIdx === -1 && sName) {
      matchedIdx = erpOrders.findIndex((erp, idx) => !matchedErpIndices.has(idx) && (erp.item_name || '').trim().toLowerCase() === sName);
    }

    if (matchedIdx !== -1) {
      matchedErpIndices.add(matchedIdx);
      const erp = erpOrders[matchedIdx];
      const matchStatus: MatchStatus = shadow.actual_qty === erp.quantity ? 'MATCH' : 'QTY_MISMATCH';
      items.push({
        processId: erp.processId || erp.order_number || shadow.order_number || shadow.work_order || `PRC-${sIdx + 1}`,
        item_code: erp.item_code || shadow.item_code,
        item_name: erp.item_name || shadow.item_name,
        worker: erp.worker || '-',
        shadowQty: shadow.actual_qty,
        erpQty: erp.quantity,
        matchStatus
      });
    } else {
      items.push({
        processId: shadow.order_number || shadow.work_order || `현장-${shadow.row_number || sIdx + 1}`,
        item_code: shadow.item_code,
        item_name: shadow.item_name,
        worker: '-',
        shadowQty: shadow.actual_qty,
        erpQty: undefined,
        matchStatus: 'SHADOW_ONLY'
      });
    }
  }

  for (let eIdx = 0; eIdx < erpOrders.length; eIdx++) {
    if (!matchedErpIndices.has(eIdx)) {
      const erp = erpOrders[eIdx];
      items.push({
        processId: erp.processId || erp.order_number || `ERP-${eIdx + 1}`,
        item_code: erp.item_code,
        item_name: erp.item_name,
        worker: erp.worker || '-',
        shadowQty: undefined,
        erpQty: erp.quantity,
        matchStatus: 'ERP_ONLY'
      });
    }
  }

  return {
    items,
    matchedCount: items.filter(i => i.matchStatus === 'MATCH').length,
    qtyMismatchCount: items.filter(i => i.matchStatus === 'QTY_MISMATCH').length,
    erpOnlyCount: items.filter(i => i.matchStatus === 'ERP_ONLY').length,
    shadowOnlyCount: items.filter(i => i.matchStatus === 'SHADOW_ONLY').length
  };
}
