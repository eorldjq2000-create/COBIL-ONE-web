import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { authorizeLotRead } from '@/lib/inventory/lots/lotReadAuth';
import { parseRange, buildByClient } from '@/lib/inventory/lots/lotByClient';
import {
  readClientMovements,
  readLotExpiries,
} from '@/lib/inventory/lots/lotReadClient';
import {
  parseFormat,
  lotExportLimit,
  xlsxResponse,
  byClientSheets,
} from '@/lib/inventory/lots/lotXlsx';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeLotRead(req);
    if ('res' in auth) {
      return auth.res;
    }

    const { ctx } = auth;
    if (!ctx.canViewSales) {
      return NextResponse.json({ error: 'SALES_VIEW_REQUIRED' }, { status: 403 });
    }

    const { searchParams } = new URL(req.url);
    const rawClientId = searchParams.get('clientId');
    const clientId = rawClientId ? rawClientId.trim() : '';

    if (!clientId || !/^[A-Za-z0-9_-]{1,128}$/.test(clientId)) {
      return NextResponse.json({ error: 'INVALID_REQUEST' }, { status: 400 });
    }

    const rangeRes = parseRange(
      searchParams.get('from'),
      searchParams.get('to'),
      ctx.nowMs
    );
    if (!rangeRes.ok) {
      return NextResponse.json({ error: 'INVALID_RANGE' }, { status: 400 });
    }

    const format = parseFormat(searchParams.get('format'));
    if (format === null) {
      return NextResponse.json({ error: 'INVALID_FORMAT' }, { status: 400 });
    }

    if (format === 'xlsx') {
      const limitRes = await lotExportLimit(ctx.uid);
      if (limitRes) {
        return limitRes;
      }
    }

    const { db, cc, scope, nowMs } = ctx;
    const movRes = await readClientMovements(
      db,
      cc,
      clientId,
      rangeRes.fromMs,
      rangeRes.toEndMs
    );

    const lotIds = movRes.docs
      .filter(
        (m: any) =>
          (m.type === 'OUT' || m.type === 'RETRO_OUT') &&
          typeof m.lot_id === 'string' &&
          m.lot_id.trim()
      )
      .map((m: any) => m.lot_id.trim());

    const expiries = await readLotExpiries(db, cc, lotIds);

    const payload = buildByClient({
      movements: movRes.docs,
      expiries,
      scope,
      clientId,
      from: rangeRes.from,
      to: rangeRes.to,
      truncated: movRes.truncated,
    });

    if (format === 'xlsx') {
      return xlsxResponse('lot-by-client', nowMs, byClientSheets(payload));
    }

    return NextResponse.json(payload);
  } catch (err: unknown) {
    return apiError(err);
  }
}
