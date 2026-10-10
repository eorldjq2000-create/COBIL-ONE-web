import { LotGuardError } from '@/lib/inventory/lots/lotGuard';
import type { LotReadCtx } from '@/lib/inventory/lots/lotReadAuth';
import { filterByScope } from '@/lib/branch/serverScope';
import { toMs } from '@/lib/inventory/lots/lotListView';
import { maskClientForViewer } from '@/lib/inventory/lots/maskClient';

export interface ListUnassignedQuery {
  status: 'open' | 'closed';
  month: string | null;
}

export interface UnassignedRow {
  movement_id: string;
  shipped_date: string | null;
  shipment_id: string | null;
  shipment_no: string | null;
  client_id?: string | null;
  client_name?: string | null;
  warehouse_id: string | null;
  inventory_item_id: string | null;
  item_name: string | null;
  qty: number;
  open_qty: number;
  unresolved: boolean;
  is_food: boolean;
  by_name: string | null;
  closed_reason: string | null;
}

export async function listUnassigned(
  ctx: LotReadCtx,
  q: ListUnassignedQuery
): Promise<{ rows: UnassignedRow[]; truncated: boolean }> {
  if (q.status !== 'open' && q.status !== 'closed') {
    throw new LotGuardError('INVALID_STATUS', 400);
  }

  if (q.month !== null && q.month !== undefined) {
    if (typeof q.month !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(q.month)) {
      throw new LotGuardError('INVALID_MONTH', 400);
    }
  }

  let ref = ctx.db
    .collection('Companies')
    .doc(ctx.cc)
    .collection('LotMovements')
    .where('type', '==', 'OUT_UNASSIGNED')
    .where('unresolved', '==', q.status === 'open');

  if (q.month) {
    ref = ref.where('month', '==', q.month);
  }

  const snap = await ref.limit(501).get();
  const rawDocs = (snap?.docs || []).map((d: any) => ({
    id: d.id,
    ...(d.data?.() ?? {}),
  }));

  const filtered = filterByScope(rawDocs, ctx.scope);
  filtered.sort((a: any, b: any) => (toMs(b.at) ?? 0) - (toMs(a.at) ?? 0));

  const truncated = (snap?.docs?.length ?? 0) > 500 || filtered.length > 500;
  const rows = filtered.slice(0, 500).map((data: any) => {
    const row: UnassignedRow = {
      movement_id: data.movement_id || data.id,
      shipped_date: data.shipped_date ?? null,
      shipment_id: data.shipment_id ?? null,
      shipment_no: data.shipment_no ?? null,
      client_id: data.client_id ?? null,
      client_name: data.client_name ?? null,
      warehouse_id: data.warehouse_id ?? null,
      inventory_item_id: data.inventory_item_id ?? null,
      item_name: data.item_name ?? null,
      qty: data.qty ?? 0,
      open_qty: data.open_qty ?? 0,
      unresolved: Boolean(data.unresolved),
      is_food: Boolean(data.is_food),
      by_name: data.by_name ?? null,
      closed_reason: data.close_reason ?? null,
    };
    return maskClientForViewer(ctx.canViewSales, row);
  });

  return { rows, truncated };
}
