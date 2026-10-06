import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { getAdminDb } from '@/lib/firebase-admin';
import { toKstDateString } from '@/lib/kst';
import { apiError } from '@/lib/apiErrorResponse';

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ target: string }> }
) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const { uid, userData } = authResult;
    if (!isBillingOwner(uid, userData)) {
      return NextResponse.json({ error: 'FORBIDDEN', message: '동의 권한이 없습니다.' }, { status: 403 });
    }

    const { target } = await params;
    const body = await request.json().catch(() => ({}));
    const decision = body?.decision;
    if (decision !== 'AGREE' && decision !== 'DECLINE') {
      return NextResponse.json({ error: 'INVALID_DECISION', message: 'decision 은 AGREE 또는 DECLINE 이어야 합니다.' }, { status: 400 });
    }

    const company_code = userData.company_code || uid;
    const db = getAdminDb();
    const noticeRef = db.collection('Companies').doc(company_code).collection('PriceNotices').doc(target);
    const noticeSnap = await noticeRef.get();

    if (!noticeSnap.exists) {
      return NextResponse.json({ error: 'NOT_FOUND', message: '해당 가격 변경 고지를 찾을 수 없습니다.' }, { status: 404 });
    }

    const noticeData = noticeSnap.data() || {};
    const today = toKstDateString(new Date());

    // 동의 가능 창: status === 'PENDING' 이고 오늘 ∈ [sent_on, target)
    const isPending = noticeData.status === 'PENDING';
    const sentOn = String(noticeData.sent_on || '');
    const inWindow = today >= sentOn && today < target;

    if (!isPending || !inWindow) {
      return NextResponse.json({
        error: 'CONSENT_WINDOW_CLOSED',
        message: '동의 가능 기간이 아니거나 이미 처리된 고지입니다.',
      }, { status: 409 });
    }

    const now = new Date();
    if (decision === 'AGREE') {
      const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
      const userAgent = request.headers.get('user-agent') || 'unknown';
      await noticeRef.update({
        status: 'CONSENTED',
        consent: {
          at: now,
          uid,
          ip: clientIp,
          ua: userAgent,
          version: body.version || 'v1',
        },
        updated_at: now,
      });
    } else {
      await noticeRef.update({
        status: 'DECLINED',
        updated_at: now,
      });
      await db.collection('Companies').doc(company_code).update({
        'billing.auto_pay': false,
        'billing.status': 'ENDED',
        'billing.end_reason': 'NO_PRICE_CONSENT',
        'billing.updated_at': now,
      });
    }

    return NextResponse.json({ success: true, decision });
  } catch (error: any) {
    return apiError(error);
  }
}
