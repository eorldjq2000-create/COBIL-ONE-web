export const dynamic = 'force-dynamic';

import { NextRequest, NextResponse } from 'next/server';
import { getFirestore } from 'firebase-admin/firestore';
import { authorizePriceList, priceListError } from '../../_auth';
import { PriceListService } from '@/services/sales/priceList';

// 변경 로그: price_id 등호 + 문서 id 순 limit 200 커서 (새 복합 인덱스 없음)
export async function GET(req: NextRequest, { params }: { params: Promise<{ priceId: string }> }) {
  try {
    const auth = await authorizePriceList(req, 'V');
    if (auth instanceof NextResponse) return auth;
    const { priceId } = await params;
    const doc = await getFirestore().collection('Companies').doc(auth.company_code).collection('ClientPrices').doc(priceId).get();
    if (!doc.exists) return NextResponse.json({ error: '단가표를 찾을 수 없습니다.', code: 'PRICE_NOT_FOUND' }, { status: 404 });
    const res = await PriceListService.getHistory(auth.company_code, priceId, req.nextUrl.searchParams.get('cursor') || undefined);
    return NextResponse.json({ success: true, ...res });
  } catch (error) {
    return priceListError(error);
  }
}
