import { NextRequest, NextResponse } from 'next/server';
import { verifyUser } from '@/lib/api-auth';
import { activateAutoPay } from '@/services/billing/autoPayActivate';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const body = await request.json().catch(() => ({}));
    const { paymentId, billingKey, consent } = body || {};

    if (!paymentId || !billingKey || !consent) {
      return NextResponse.json({ error: 'MISSING_PARAMS', message: '필수 요청 정보가 누락되었습니다.' }, { status: 400 });
    }

    const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || request.headers.get('x-real-ip') || undefined;
    const ua = request.headers.get('user-agent') || undefined;

    const res = await activateAutoPay({
      uid: authResult.uid,
      company_code: authResult.userData.company_code || authResult.uid,
      userDocData: authResult.userData,
      paymentId,
      billingKey,
      consent,
      ip,
      ua,
    });

    if (res.status !== 200) {
      return NextResponse.json({ error: res.error, message: res.message }, { status: res.status });
    }

    return NextResponse.json(res.data, { status: 200 });
  } catch (err: unknown) {
    console.error('POST /api/portone/billing-key/activate error:', err);
    return NextResponse.json({ error: 'INTERNAL_ERROR', message: '자동결제 처리 중 서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
