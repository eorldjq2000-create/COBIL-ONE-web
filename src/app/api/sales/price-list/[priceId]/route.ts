export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { authorizePriceList, priceListError } from '../_auth';
import { PriceListService } from '@/services/sales/priceList';

// 아직 시작 안 한 기간만 삭제. 시작된 기간은 서비스가 409 PERIOD_ALREADY_STARTED.
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ priceId: string }> }) {
  try {
    const auth = await authorizePriceList(req, 'W');
    if (auth instanceof NextResponse) return auth;
    const idKey = req.headers.get('x-idempotency-key') || req.headers.get('idempotency-key');
    if (!idKey) {
      return NextResponse.json({ error: 'Idempotency-Key 헤더가 필요합니다.', code: 'INVALID_INPUT' }, { status: 400 });
    }
    const { priceId } = await params;
    const period = Number(req.nextUrl.searchParams.get('period'));
    const rev = Number(req.nextUrl.searchParams.get('expected_rev'));
    if (!Number.isInteger(period) || !Number.isInteger(rev) || rev < 0) {
      return NextResponse.json({ error: 'period·expected_rev 가 필요합니다.', code: 'INVALID_INPUT' }, { status: 400 });
    }
    const res = await PriceListService.deletePeriod(auth.company_code, priceId, period, rev, auth.uid, idKey);
    return NextResponse.json({ success: true, ...res });
  } catch (error) {
    return priceListError(error);
  }
}
