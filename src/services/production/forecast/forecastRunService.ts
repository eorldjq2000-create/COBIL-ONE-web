import type { Firestore } from 'firebase-admin/firestore';
import { buildForecastSnapshot, ItemDemandInput } from '@/lib/forecast/forecastEngine';
import { ForecastRunSnapshot } from '@/lib/forecast/types';
import { toKstDateString } from '@/lib/kst';

interface RawSalesOrderItem {
  item_id?: string;
  item_code?: string;
  item_name?: string;
  product_name?: string;
  qty?: number | string;
  quantity?: number | string;
}

export function extractMonthlyDemandsFromOrders(orders: any[]): ItemDemandInput[] {
  const itemMap = new Map<string, { itemName: string; monthMap: Map<string, number> }>();

  for (const doc of orders) {
    const data = typeof doc?.data === 'function' ? doc.data() : (doc || {});
    if (data.status === 'CANCELED') continue;

    const dateVal = data.due_date || data.delivery_date || data.order_date || data.created_at;
    let kstMonth = '';
    if (typeof dateVal === 'string' && dateVal.length >= 7) {
      kstMonth = dateVal.slice(0, 7);
    } else if (dateVal?.toDate) {
      kstMonth = toKstDateString(dateVal.toDate()).slice(0, 7);
    } else if (dateVal instanceof Date) {
      kstMonth = toKstDateString(dateVal).slice(0, 7);
    } else {
      kstMonth = toKstDateString(new Date()).slice(0, 7);
    }

    const items: RawSalesOrderItem[] = Array.isArray(data.items) && data.items.length > 0
      ? data.items
      : [{
          item_id: data.item_code || data.item_id || data.product_name,
          item_name: data.product_name || data.item_name || '미등록 자재',
          qty: data.qty ?? data.quantity ?? 1,
        }];

    for (const item of items) {
      const id = String(item.item_id || item.item_code || item.item_name || '').trim();
      const name = String(item.item_name || item.product_name || id).trim();
      const qty = Number(item.qty ?? item.quantity) || 0;
      if (!id || qty <= 0) continue;

      if (!itemMap.has(id)) {
        itemMap.set(id, { itemName: name, monthMap: new Map() });
      }
      const record = itemMap.get(id)!;
      const prev = record.monthMap.get(kstMonth) || 0;
      record.monthMap.set(kstMonth, prev + qty);
    }
  }

  const result: ItemDemandInput[] = [];
  for (const [itemId, record] of itemMap.entries()) {
    const history = Array.from(record.monthMap.entries())
      .map(([month, qty]) => ({ month, qty }))
      .sort((a, b) => a.month.localeCompare(b.month));
    result.push({ itemId, itemName: record.itemName, history });
  }
  return result;
}

export async function executeForecastRun(
  db: Firestore,
  company_code: string,
  targetMonth: string,
  uid: string
): Promise<ForecastRunSnapshot> {
  const companyRef = db.collection('Companies').doc(company_code);
  const snap = await companyRef.collection('SalesOrders').limit(1000).get();
  const itemInputs = extractMonthlyDemandsFromOrders(snap.docs);

  const snapshot = buildForecastSnapshot(itemInputs, targetMonth, uid, 3);
  const normalizedMonth = targetMonth.replace('-', '');
  await companyRef.collection('ForecastRuns').doc(normalizedMonth).set(snapshot);

  return snapshot;
}
