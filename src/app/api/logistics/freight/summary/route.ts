import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/firebaseAdmin';
import { runFreightRoute } from '@/lib/logistics/freightRoute';
import { parseMonth } from '@/lib/logistics/freightMonth';
import { summarizeFreight } from '@/lib/logistics/freightSummary';
import { loadMonthCosts } from '@/services/logistics/freightLedgerRead';
import { buildFreightWorkbook } from '@/services/logistics/freightXlsx';

const err = (msg: string, status: number, code?: string) =>
  Object.assign(new Error(msg), { status, code });

export async function GET(req: NextRequest) {
  return runFreightRoute(
    req,
    'V',
    async ({ cc, uid, userData }) => {
      const rawMonth = req.nextUrl.searchParams.get('month');
      const cleanMonth = parseMonth(rawMonth);
      if (!cleanMonth) {
        throw err('달 형식이 올바르지 않습니다 (YYYY-MM).', 400, 'INVALID_MONTH');
      }

      const format = req.nextUrl.searchParams.get('format');
      const { closed, costs, truncated } = await loadMonthCosts(db, cc, cleanMonth, { uid, userData });
      const summary = summarizeFreight(costs as any);

      if (format === 'xlsx') {
        const costItems = costs.map((c: any) => ({
          id: c.id,
          type: c.type,
          vendor_name: c.vendor_name ?? null,
          sheet_id: c.sheet_id ?? null,
          shipment_id: c.shipment_id ?? null,
          tracking_number: c.tracking_number ?? null,
          amount: typeof c.amount === 'number' ? c.amount : null,
          billed_amount: typeof c.billed_amount === 'number' ? c.billed_amount : null,
          confirmed: c.confirmed === true,
          memo: c.memo ?? '',
        }));

        const buffer = await buildFreightWorkbook(cleanMonth, summary, costItems);
        const filename = `freight-${cleanMonth.replace('-', '')}.xlsx`;
        const raw = new NextResponse(buffer as any, {
          headers: {
            'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            'Content-Disposition': `attachment; filename="${filename}"`,
          },
        });
        return { raw };
      }

      return {
        body: {
          month: cleanMonth,
          closed,
          rows: summary.rows,
          total: summary.total,
          truncated,
        },
      };
    },
    '운임 월 정산 요약 조회에 실패했습니다.'
  );
}
