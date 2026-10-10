import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { filterByScope } from '@/lib/branch/serverScope';
import { authorizeLotRead } from '@/lib/inventory/lots/lotReadAuth';
import { parseFormat, lotExportLimit, xlsxResponse, traceSheets } from '@/lib/inventory/lots/lotXlsx';
import { buildTrace } from '@/lib/inventory/lots/lotTimeline';
import {
  readLot,
  readLotMovements,
  readItemAutoOuts,
  readPossibleUnassigned,
  readHolds,
} from '@/lib/inventory/lots/lotRead';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: Promise<{ lotId: string }> | { lotId: string } }
) {
  try {
    const params = await context.params;
    const lotId = params?.lotId ? params.lotId.trim() : '';

    if (!lotId || !/^[A-Za-z0-9_-]{1,64}$/.test(lotId)) {
      return NextResponse.json({ error: 'INVALID_LOT_ID' }, { status: 400 });
    }

    const format = parseFormat(new URL(req.url).searchParams.get('format'));
    if (format === null) {
      return NextResponse.json({ error: 'INVALID_FORMAT' }, { status: 400 });
    }

    const auth = await authorizeLotRead(req);
    if ('res' in auth) {
      return auth.res;
    }
    const { db, cc, scope, canViewSales, nowMs } = auth.ctx;

    if (format === 'xlsx') {
      const limitRes = await lotExportLimit(auth.ctx.uid);
      if (limitRes) return limitRes;
    }

    const lot = await readLot(db, cc, lotId);
    if (!lot || (scope !== 'ALL' && filterByScope([lot], scope).length === 0)) {
      return NextResponse.json({ error: 'LOT_NOT_FOUND' }, { status: 404 });
    }

    const isV2 = lot.lot_scheme === 'V2';
    if (isV2) {
      const [movRes, autoOutRes, unassignedRes, holdsRes] = await Promise.all([
        readLotMovements(db, cc, lotId),
        readItemAutoOuts(db, cc, lot.warehouse_id, lot.inventory_item_id),
        readPossibleUnassigned(db, cc, lot.warehouse_id, lot.inventory_item_id),
        readHolds(db, cc, lotId),
      ]);

      const trace = buildTrace({
        lot,
        movements: movRes.docs,
        autoOuts: autoOutRes.docs,
        unassigned: unassignedRes.docs,
        holds: holdsRes.docs,
        canViewSales,
        nowMs,
        truncated: {
          movements: movRes.truncated,
          auto_out: autoOutRes.truncated,
          unassigned: unassignedRes.truncated,
          holds: holdsRes.truncated,
        },
      });
      if (format === 'xlsx') return xlsxResponse('lot-trace', nowMs, traceSheets(trace));
      return NextResponse.json(trace);
    }

    const holdsRes = await readHolds(db, cc, lotId);
    const trace = buildTrace({
      lot,
      movements: [],
      autoOuts: [],
      unassigned: [],
      holds: holdsRes.docs,
      canViewSales,
      nowMs,
      truncated: {
        movements: false,
        auto_out: false,
        unassigned: false,
        holds: holdsRes.truncated,
      },
    });
    if (format === 'xlsx') return xlsxResponse('lot-trace', nowMs, traceSheets(trace));
    return NextResponse.json(trace);
  } catch (err: unknown) {
    return apiError(err);
  }
}
