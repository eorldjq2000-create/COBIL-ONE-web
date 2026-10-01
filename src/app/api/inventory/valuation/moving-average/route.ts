import { NextRequest, NextResponse } from 'next/server';
import { adminDb } from '@/lib/firebaseAdmin';
import { apiError } from '@/lib/apiErrorResponse';
import { calculateInboundMovingAverage, calculateOutboundValuation } from '@/lib/inventory/movingAverageValuationEngine';
import { verifyTokenWithMfa } from '@/lib/api-auth';
import { listCompanyItems } from '@/lib/inventory/companyItems';
import { checkCompanyModules } from '@/lib/subscription/apiModuleGate';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const authResult = await verifyTokenWithMfa(req);
    if ('error' in authResult) {
      return NextResponse.json({ error: authResult.error }, { status: authResult.status });
    }
    const { uid, decoded, userData } = authResult;
    if (!userData) return NextResponse.json({ error: 'User not found' }, { status: 404 });
    const company_code = userData.company_code;
    if (!company_code) return NextResponse.json({ error: 'No company associated' }, { status: 400 });

    const isSubscribed = await checkCompanyModules(company_code, ['core'], userData.role);
    if (!isSubscribed) {
      return NextResponse.json({ error: 'MODULE_NOT_SUBSCRIBED' }, { status: 403 });
    }

    const body = await req.json();
    const { action, payload } = body; // action: 'INBOUND' | 'OUTBOUND' | 'GET_VALUATION'

    if (action === 'INBOUND') {
      const result = calculateInboundMovingAverage(payload);
      return NextResponse.json({ success: true, result });
    }

    if (action === 'OUTBOUND') {
      const result = calculateOutboundValuation(payload);
      return NextResponse.json({ success: true, result });
    }

    if (action === 'GET_VALUATION') {
      const companyItems = await listCompanyItems(adminDb, company_code);
      let totalValuation = 0;
      const items = companyItems.map((item) => {
        const d = item.data;
        const qty = Number(d.quantity ?? d.stock ?? 0);
        const cost = Number(d.moving_average_cost || d.cost_price || d.price || 0);
        const val = Math.round(qty * cost);
        totalValuation += val;
        return {
          id: item.id,
          name: (d.item_name ?? d.name ?? '품목') as string,
          quantity: qty,
          moving_average_cost: cost,
          valuation_amount: val,
        };
      });

      return NextResponse.json({ success: true, totalValuation, items });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (err: any) {
    return apiError(err);
  }
}
