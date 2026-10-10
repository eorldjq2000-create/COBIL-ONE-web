import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { filterByScope } from '@/lib/branch/serverScope';
import { authorizeLotRead } from '@/lib/inventory/lots/lotReadAuth';
import { lotStatusOf } from '@/lib/inventory/lots/lotListView';
import { readLotsByNumber } from '@/lib/inventory/lots/lotRead';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawLotNumber = searchParams.get('lot_number');
    const lotNumber = rawLotNumber ? rawLotNumber.trim() : '';

    if (!lotNumber || lotNumber.length > 64 || /[\u0000-\u001f]/.test(lotNumber)) {
      return NextResponse.json({ error: 'INVALID_LOT_NUMBER' }, { status: 400 });
    }

    const auth = await authorizeLotRead(req);
    if ('res' in auth) {
      return auth.res;
    }
    const { db, cc, scope, nowMs } = auth.ctx;

    const { lots, truncated } = await readLotsByNumber(db, cc, lotNumber);
    const scopedLots = scope === 'ALL' ? lots : filterByScope(lots, scope);

    const results = scopedLots.map((lot) => {
      const isV2 = lot.lot_scheme === 'V2';
      const { status, flags } = lotStatusOf(lot, nowMs);
      return {
        lot_id: lot.id,
        lot_number: lot.lot_number,
        item_name: lot.item_name ?? '',
        warehouse_id: lot.warehouse_id,
        inventory_item_id: lot.inventory_item_id,
        lot_scheme: isV2 ? ('V2' as const) : ('LEGACY' as const),
        expiration_date: lot.expiration_date ?? null,
        remaining: isV2 ? (lot.lot_remaining_qty ?? 0) : null,
        is_open: Boolean(lot.is_open),
        status,
        flags,
      };
    });

    return NextResponse.json({ results, truncated });
  } catch (err: unknown) {
    return apiError(err);
  }
}
