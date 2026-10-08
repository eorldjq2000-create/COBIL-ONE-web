import { adminDb } from '@/lib/firebaseAdmin';
import { analyzeAbcXyz } from '@/lib/warehouse/abcXyzEngine';

export interface AbcXyzSummaryItem {
  itemCode: string;
  itemName: string;
  abcClass: 'A' | 'B' | 'C';
  xyzClass: 'X' | 'Y' | 'Z';
  matrixCode: string;
  totalAnnualValue: number;
  safetyStock: number;
  reorderPoint: number;
}

export interface AbcXyzSummaryResult {
  items: AbcXyzSummaryItem[];
  matrix: Record<string, number>;
  months: string[];
  truncated: boolean;
}

export function getKstNow(): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'numeric' }).formatToParts(new Date());
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  return { year: parseInt(map.year, 10), month: parseInt(map.month, 10) };
}

export function getLast12MonthsKst(now: { year: number; month: number }): string[] {
  const months: string[] = [];
  for (let i = 11; i >= 0; i--) {
    let y = now.year;
    let m = now.month - i;
    while (m <= 0) { m += 12; y -= 1; }
    months.push(`${y}-${String(m).padStart(2, '0')}`);
  }
  return months;
}

export function getKstYearMonth(created_at: any): string | null {
  if (!created_at) return null;
  const d = typeof created_at.toDate === 'function' ? created_at.toDate() : new Date(created_at);
  if (isNaN(d.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit' }).formatToParts(d);
  const map: Record<string, string> = {};
  for (const p of parts) map[p.type] = p.value;
  return `${map.year}-${map.month}`;
}

export async function getAbcXyzSummary(company_code: string): Promise<AbcXyzSummaryResult> {
  const nowKst = getKstNow();
  const months = getLast12MonthsKst(nowKst);
  const mStr = String(nowKst.month).padStart(2, '0');
  const startDate = new Date(`${nowKst.year - 1}-${mStr}-01T00:00:00+09:00`);

  const txSnapshot = await adminDb.collection('Companies').doc(company_code).collection('Inventory_Transactions')
    .where('created_at', '>=', startDate).limit(5000).get();
  const isTxTruncated = txSnapshot.docs.length >= 5000;

  const itemMap = new Map<string, {
    itemId: string; listId: string; itemName: string; skuCode: string; totalOutQty: number; monthlyQty: Record<string, number>;
  }>();

  for (const doc of txSnapshot.docs) {
    const data = doc.data();
    if (data.type !== 'OUT' || !data.item_id) continue;
    if (data.sub_type === '지점이동' || data.memo === 'BRANCH_TRANSFER_OUT') continue;
    const qty = Math.max(0, Number(data.quantity) || 0);
    const ym = getKstYearMonth(data.created_at);
    let agg = itemMap.get(data.item_id);
    if (!agg) {
      agg = {
        itemId: data.item_id, listId: data.list_id || '',
        itemName: data.item_name || data.item_id, skuCode: data.sku_code || data.item_id,
        totalOutQty: 0, monthlyQty: {},
      };
      itemMap.set(data.item_id, agg);
    }
    agg.totalOutQty += qty;
    if (ym && months.includes(ym)) agg.monthlyQty[ym] = (agg.monthlyQty[ym] || 0) + qty;
  }

  const initialMatrix = { AX: 0, AY: 0, AZ: 0, BX: 0, BY: 0, BZ: 0, CX: 0, CY: 0, CZ: 0 };
  if (itemMap.size === 0) {
    return { items: [], matrix: initialMatrix, months, truncated: isTxTruncated };
  }

  let itemList = Array.from(itemMap.values());
  let isItemTruncated = false;
  if (itemList.length > 300) {
    itemList.sort((a, b) => b.totalOutQty - a.totalOutQty);
    itemList = itemList.slice(0, 300);
    isItemTruncated = true;
  }

  const prices = await Promise.all(itemList.map(async (item) => {
    if (!item.listId) return 0;
    try {
      const snap = await adminDb.collection('Companies').doc(company_code).collection('Lists').doc(item.listId).collection('Items').doc(item.itemId).get();
      return Number(snap.data()?.price) || 0;
    } catch {
      return 0;
    }
  }));

  const analyzed = itemList.map((item, idx) => {
    const monthlyDemands = months.map((m) => item.monthlyQty[m] || 0);
    const res = analyzeAbcXyz({ itemCode: item.skuCode, itemName: item.itemName, unitPrice: prices[idx], monthlyDemands, leadTimeDays: 7 });
    return {
      itemCode: res.itemCode, itemName: res.itemName, xyzClass: res.xyzClass,
      totalAnnualValue: res.totalAnnualValue, safetyStock: res.safetyStock, reorderPoint: res.reorderPoint,
    };
  }).sort((a, b) => b.totalAnnualValue - a.totalAnnualValue);

  const totalValue = analyzed.reduce((sum, it) => sum + it.totalAnnualValue, 0);
  let runningSum = 0;
  const matrix: Record<string, number> = { ...initialMatrix };

  const items: AbcXyzSummaryItem[] = analyzed.map((item) => {
    let abcClass: 'A' | 'B' | 'C' = 'C';
    if (totalValue > 0) {
      const prevRatio = runningSum / totalValue;
      if (prevRatio < 0.80) abcClass = 'A';
      else if (prevRatio < 0.95) abcClass = 'B';
      else abcClass = 'C';
      runningSum += item.totalAnnualValue;
    }
    const matrixCode = `${abcClass}${item.xyzClass}`;
    if (matrix[matrixCode] !== undefined) matrix[matrixCode] += 1;
    return {
      itemCode: item.itemCode, itemName: item.itemName, abcClass, xyzClass: item.xyzClass,
      matrixCode, totalAnnualValue: item.totalAnnualValue, safetyStock: item.safetyStock, reorderPoint: item.reorderPoint,
    };
  });

  return { items, matrix, months, truncated: isTxTruncated || isItemTruncated };
}
