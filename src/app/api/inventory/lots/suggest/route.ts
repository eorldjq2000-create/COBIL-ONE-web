import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { getLotPolicy } from '@/lib/inventory/lotPolicy';
import { isLotItem } from '@/lib/inventory/lots/lotGuard';
import { computeLotBalance } from '@/lib/inventory/lots/lotBalance';
import { suggestFefo } from '@/lib/inventory/lots/suggestFefo';
import { authorizeLotRead } from '@/lib/inventory/lots/lotReadAuth';
import {
  readWarehouse,
  warehouseInScope,
  readItem,
  readOpenV2Lots,
} from '@/lib/inventory/lots/lotRead';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeLotRead(req);
    if ('res' in auth) {
      return auth.res;
    }

    const { searchParams } = new URL(req.url);
    const rawWh = searchParams.get('warehouseId');
    const rawItem = searchParams.get('itemId');
    const rawQty = searchParams.get('qty');

    const warehouseId = rawWh ? rawWh.trim() : '';
    const itemId = rawItem ? rawItem.trim() : '';
    const qtyStr = rawQty ? rawQty.trim() : '';

    if (
      !warehouseId ||
      warehouseId.length > 128 ||
      warehouseId.includes('/') ||
      !itemId ||
      itemId.length > 128 ||
      itemId.includes('/') ||
      !qtyStr ||
      !/^[1-9][0-9]{0,8}$/.test(qtyStr)
    ) {
      return NextResponse.json({ error: 'INVALID_REQUEST' }, { status: 400 });
    }

    const { db, cc, scope, nowMs } = auth.ctx;

    const wh = await readWarehouse(db, cc, warehouseId);
    if (!wh || !warehouseInScope(scope, wh)) {
      return NextResponse.json({ error: 'WAREHOUSE_NOT_FOUND' }, { status: 404 });
    }

    const item = await readItem(db, cc, warehouseId, itemId);
    if (!item) {
      return NextResponse.json({ error: 'ITEM_NOT_FOUND' }, { status: 404 });
    }

    if (!isLotItem(item)) {
      return NextResponse.json({
        picks: [],
        not_tracked: true,
      });
    }

    const openLotsRes = await readOpenV2Lots(db, cc, warehouseId, itemId);
    const lots = openLotsRes.lots || [];
    const balance = computeLotBalance(item, lots);
    const policyConf = await getLotPolicy(db, cc);
    const qty = Number(qtyStr);

    const unassignedPool = Math.max(0, (item.quantity ?? 0) - (item.lot_assigned_qty ?? 0));
    const legacyOpen = item.lot_legacy_open ?? 0;

    const fefoResult = suggestFefo(lots, qty, nowMs, {
      is_food: item.is_food === true,
      unassigned_pool: unassignedPool,
      legacy_open: legacyOpen,
      policy: policyConf.policy,
    });

    const counterMismatch = openLotsRes.truncated
      ? Boolean(item.lot_counter_mismatch)
      : balance.counter_mismatch;

    return NextResponse.json({
      ...fefoResult,
      not_tracked: false,
      counter_mismatch: counterMismatch,
      lots_truncated: openLotsRes.truncated,
    });
  } catch (err: unknown) {
    return apiError(err);
  }
}
