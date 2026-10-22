import { NextRequest, NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { authorizeLotRead } from '@/lib/inventory/lots/lotReadAuth';
import { parseFormat, lotExportLimit, xlsxResponse } from '@/lib/inventory/lots/lotXlsx';
import { reportSheets } from '@/lib/inventory/lots/lotReportXlsx';
import { buildLotReport } from '@/services/inventory/lotReport';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeLotRead(req);
    if ('res' in auth) {
      return auth.res;
    }

    const { ctx } = auth;
    const { searchParams } = new URL(req.url);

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

    const rawMonth = searchParams.get('month');
    const payload = await buildLotReport(ctx, rawMonth);

    if (format === 'xlsx') {
      return xlsxResponse('lot-report', ctx.nowMs, reportSheets(payload));
    }

    return NextResponse.json(payload);
  } catch (err: unknown) {
    return apiError(err);
  }
}
