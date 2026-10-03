import crypto from 'crypto';
import { isHqBranch, sameBranch } from '@/lib/branch/isHqBranch';
import { RankWeight, type RankType } from '@/constants/rankWeight';

export interface ReturnItemInput {
  item_id: string; item_name?: string; unit_price: number;
  total_qty: number; prev_returned_qty: number; return_qty: number;
}
export interface ShipmentItemState {
  item_id: string; qty: number; returned_qty?: number;
}
export interface CalculateReturnAmountsParams {
  originalLedger: { supply_amount: number; vat: number };
  prevReturnedSupply?: number; prevReturnedVat?: number;
  returnItems: ReturnItemInput[]; allShipmentItems?: ShipmentItemState[];
}
export interface CalculatedItemAmount {
  item_id: string; item_name?: string; qty: number; unit_price: number;
  supply: number; vat: number;
}
export interface CalculatedReturnAmounts {
  items: CalculatedItemAmount[]; supply_amount: number; vat: number;
  total_amount: number; is_full_return: boolean;
}

export const createSalesReturnError = (msg: string, status: number, code?: string) =>
  Object.assign(new Error(msg), { status, code: code || (status === 409 ? 'CONFLICT' : 'ERROR') });

export function checkBranchAccess(userBranch: string, userRank: string, userRole: string, targetBranch: string) {
  const isHQ = isHqBranch(userBranch), isMasterOrAdmin = userRole === 'master' || userRole === 'admin';
  const callerRank = (userRank as RankType) || '사원';
  if (!targetBranch) {
    if (!isMasterOrAdmin && !isHQ) throw createSalesReturnError('본사 거래에 대한 권한이 없습니다.', 403);
  } else {
    const isDirectorPlus = isMasterOrAdmin || callerRank === '대표' || (isHQ && (callerRank === '이사' || (RankWeight[callerRank] ?? 0) >= 90));
    if (!sameBranch(userBranch, targetBranch) && !isDirectorPlus) throw createSalesReturnError('타 지점 거래에 대한 권한이 없습니다.', 403);
  }
}

export function computeRequestHash(p: {
  shipmentId: string; reason_code: string; memo?: string; restock: boolean; items: Array<{ item_id: string; qty: number }>;
}): string {
  const sorted = [...p.items].map((i) => ({ item_id: String(i.item_id).trim(), qty: Number(i.qty) })).sort((a, b) => a.item_id.localeCompare(b.item_id));
  return crypto.createHash('sha256').update(JSON.stringify({
    shipmentId: p.shipmentId.trim(), items: sorted, reason_code: p.reason_code, memo: (p.memo || '').trim(), restock: Boolean(p.restock),
  })).digest('hex');
}

export function calculateReturnAmounts(params: CalculateReturnAmountsParams): CalculatedReturnAmounts {
  const { originalLedger, prevReturnedSupply = 0, prevReturnedVat = 0, returnItems, allShipmentItems } = params;

  const calculatedItems: CalculatedItemAmount[] = returnItems.map((item) => {
    const itemSupply = Math.round(item.return_qty * item.unit_price);
    const prevVat = Math.floor(item.prev_returned_qty * item.unit_price * 0.1);
    const cumulativeVat = Math.floor((item.prev_returned_qty + item.return_qty) * item.unit_price * 0.1);
    const itemVat = Math.max(0, cumulativeVat - prevVat);
    return {
      item_id: item.item_id, item_name: item.item_name, qty: item.return_qty,
      unit_price: item.unit_price, supply: itemSupply, vat: itemVat,
    };
  });

  let totalSupply = calculatedItems.reduce((acc, it) => acc + it.supply, 0);
  let totalVat = calculatedItems.reduce((acc, it) => acc + it.vat, 0);

  let isFullReturn = false;
  if (allShipmentItems && allShipmentItems.length > 0) {
    isFullReturn = allShipmentItems.every((sItem) => {
      const returning = returnItems.find((r) => r.item_id === sItem.item_id);
      const addedQty = returning ? returning.return_qty : 0;
      return (sItem.returned_qty || 0) + addedQty >= sItem.qty;
    });
  } else {
    isFullReturn = returnItems.every((r) => r.prev_returned_qty + r.return_qty >= r.total_qty);
  }

  if (isFullReturn) {
    const remainSupply = Math.max(0, originalLedger.supply_amount - prevReturnedSupply);
    const remainVat = Math.max(0, originalLedger.vat - prevReturnedVat);
    const diffSupply = remainSupply - totalSupply;
    const diffVat = remainVat - totalVat;
    if (calculatedItems.length > 0) {
      const lastItem = calculatedItems[calculatedItems.length - 1];
      lastItem.supply += diffSupply;
      lastItem.vat += diffVat;
    }
    totalSupply = remainSupply;
    totalVat = remainVat;
  } else {
    const maxSupply = Math.max(0, originalLedger.supply_amount - prevReturnedSupply);
    const maxVat = Math.max(0, originalLedger.vat - prevReturnedVat);
    if (totalSupply > maxSupply) {
      const diff = maxSupply - totalSupply;
      if (calculatedItems.length > 0) calculatedItems[calculatedItems.length - 1].supply += diff;
      totalSupply = maxSupply;
    }
    if (totalVat > maxVat) {
      const diff = maxVat - totalVat;
      if (calculatedItems.length > 0) calculatedItems[calculatedItems.length - 1].vat += diff;
      totalVat = maxVat;
    }
  }

  return {
    items: calculatedItems, supply_amount: totalSupply, vat: totalVat,
    total_amount: totalSupply + totalVat, is_full_return: isFullReturn,
  };
}
