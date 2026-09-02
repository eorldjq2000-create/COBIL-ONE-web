import { apiError } from '@/lib/apiErrorResponse';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { checkWritePermission } from '@/utils/permissions';

export async function POST(req: NextRequest) {
  try {
    const auth = await verifyUser(req);
    if (auth.error || !auth.userData || !auth.uid) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    const { uid, userData } = auth;
    const company_code = userData.company_code;

    if (!company_code) {
      return NextResponse.json({ error: 'No company associated' }, { status: 400 });
    }

    const body = await req.json();
    // eslint-disable-next-line no-restricted-syntax -- 요청 페이로드 키 호환. 값은 테넌트 위장 탐지(403)에만 쓰고 저장하지 않는다
    const { companyCode: bodyCompanyCode, action, payload } = body || {};

    if (bodyCompanyCode && bodyCompanyCode !== company_code) {
      return NextResponse.json({ error: 'TENANT_MISMATCH' }, { status: 403 });
    }

    if (!action) {
      return NextResponse.json({ error: '필수 파라미터 누락' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    // 발주 권장 큐 적재 = 재고 보충 행위. 구매 전용 권한 키가 없어 재고 라우트(inventory/*)와 같은 canManageWarehouse를 쓴다(2026-09-02).
    const canWrite = await checkWritePermission(uid, company_code, 'canManageWarehouse', adminDb);
    if (!canWrite) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    if (action === 'DISPATCH_PURCHASE_RECOMMENDATION') {
      if (!payload) {
        return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
      }

      const { itemCode, recommendedQty, leadTimeDays } = payload;

      if (
        !itemCode ||
        typeof recommendedQty !== 'number' ||
        recommendedQty <= 0 ||
        typeof leadTimeDays !== 'number' ||
        leadTimeDays < 0
      ) {
        return NextResponse.json({ error: 'Invalid payload parameters' }, { status: 400 });
      }

      const companyRef = adminDb.collection('Companies').doc(company_code);
      const poQueueRef = companyRef.collection('PurchaseRecommendationQueue').doc();
      await poQueueRef.set({
        item_code: itemCode,
        recommended_qty: recommendedQty,
        lead_time_days: leadTimeDays,
        status: 'RECOMMENDED',
        created_at: new Date().toISOString(),
        created_by: uid,
      });

      return NextResponse.json({
        success: true,
        message: `자재 #${itemCode} (${recommendedQty} EA) 권장 구매 발주 알림이 구매팀에 푸시 디스패치되었습니다.`,
      });
    }

    return NextResponse.json({ error: 'Invalid BI Action' }, { status: 400 });
  } catch (err: any) {
    return apiError(err);
  }
}
