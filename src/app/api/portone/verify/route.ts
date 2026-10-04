import { resolvePendingEndDate } from '@/lib/billing/midTermProration';
import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { checkRateLimit } from '@/lib/rateLimit';
import { verifyUser } from '@/lib/api-auth';
import { kstEndOfDayAfter } from '@/lib/kst';
import { validateSubscriptionPayment } from '@/lib/billing/paymentValidation';
import { applySubscriptionPayment } from '@/lib/billing/applySubscriptionPayment';
import { computeRenewalEndDate, isSameModuleConfig } from '@/lib/billing/renewalEndDate';

export async function POST(request: NextRequest) {
  try {
    const authResult = await verifyUser(request);
    if (authResult.error || !authResult.userData) {
      return NextResponse.json({ error: authResult.error || 'Unauthorized' }, { status: authResult.status || 401 });
    }

    const body = await request.json().catch(() => ({}));
    const { paymentId } = body || {};
    if (!paymentId) {
      return NextResponse.json({ error: '결제 ID가 없습니다.' }, { status: 400 });
    }

    const portoneSecret = process.env.PORTONE_API_SECRET;
    if (!portoneSecret) {
      return NextResponse.json({ error: '서버 설정 오류' }, { status: 500 });
    }

    const response = await fetchWithTimeout(
      `https://api.portone.io/payments/${paymentId}`,
      {
        method: 'GET',
        headers: {
          Authorization: `PortOne ${portoneSecret}`,
          'Content-Type': 'application/json',
        },
      },
      10000
    );

    if (!response.ok) {
      return NextResponse.json({ error: '결제 검증에 실패했습니다.' }, { status: 400 });
    }

    const paymentData = await response.json();
    if (paymentData.status !== 'PAID') {
      return NextResponse.json({ error: '결제가 완료되지 않았습니다.' }, { status: 400 });
    }

    const adminDb = getAdminDb();
    const pendingRef = adminDb.collection('PendingPayments').doc(paymentId);
    const pendingSnap = await pendingRef.get();

    if (!pendingSnap.exists) {
      return NextResponse.json({ error: '해당 결제 요청 정보를 찾을 수 없습니다.' }, { status: 404 });
    }

    const pendingData = pendingSnap.data() as Record<string, unknown>;
    const validation = validateSubscriptionPayment(pendingData, paymentData, {
      uid: authResult.uid,
      company_code: authResult.userData.company_code,
    });

    if (!validation.valid) {
      if (validation.error === 'ALREADY_PROCESSED') {
        return NextResponse.json({ message: '이미 처리된 결제입니다.' });
      }
      if (validation.code === 'EXPIRED_PAID_REFUND_REQUIRED') {
        await pendingRef.update({
          status: 'EXPIRED_PAID_REFUND_REQUIRED',
          error: 'PAYMENT_EXPIRED',
          updated_at: new Date(),
        });
        return NextResponse.json({ error: validation.message || validation.error, code: 'EXPIRED_PAID_REFUND_REQUIRED' }, { status: 400 });
      }
      if (validation.code === 'LEGACY_PENDING_REVIEW_REQUIRED') {
        await pendingRef.update({
          status: 'LEGACY_PENDING_REVIEW_REQUIRED',
          error: 'LEGACY_PENDING_NO_EXPIRES_AT',
          updated_at: new Date(),
        });
        return NextResponse.json({
          error: '레거시 결제 요청에 만료 정보가 누락되어 검토가 필요합니다.',
          code: 'LEGACY_PENDING_REVIEW_REQUIRED',
        }, { status: 400 });
      }
      return NextResponse.json({ error: validation.message || validation.error }, { status: validation.status || 400 });
    }

    if (authResult.uid) {
      const rateLimit = await checkRateLimit(`portone_verify_${authResult.uid}`, 10, 3600);
      if (!rateLimit.success) {
        return NextResponse.json({ error: '요청이 너무 많습니다. 잠시 후 다시 시도해주세요.' }, { status: 429 });
      }
    }

    const now = new Date();
    const company_code = String(pendingData.company_code || authResult.userData.company_code || '').trim();

    const applyResult = await adminDb.runTransaction(async (transaction) => {
      const companyRef = adminDb.collection('Companies').doc(company_code);
      const companySnap = await transaction.get(companyRef);
      const companyData = companySnap.data() || {};

      const isRenewal = Boolean(pendingData.isRenewal);
      const isSameConfig = isSameModuleConfig(
        companyData,
        pendingData.selectedModules as Record<string, unknown>,
        pendingData.extra_seats as Record<string, unknown>
      );

      let endDate: Date;
      const keep = resolvePendingEndDate(pendingData, now.getTime());
      if (keep) {
        endDate = keep;
      } else if (isRenewal || isSameConfig) {
        const rawEnd = companyData.subscription_end_date;
        const currentEnd = rawEnd?.toDate ? rawEnd.toDate() : (rawEnd ? new Date(rawEnd) : null);
        endDate = computeRenewalEndDate(currentEnd, now, 1);
      } else {
        endDate = kstEndOfDayAfter(now, { months: 1 });
      }

      return applySubscriptionPayment({
        db: adminDb,
        tx: transaction,
        paymentId,
        pendingData,
        now,
        endDate,
        isRenewal,
        actualPayment: paymentData,
        provider: 'portone_v2',
      });
    });

    if (!applyResult.success) {
      return NextResponse.json({ error: applyResult.code, message: applyResult.message }, { status: 409 });
    }

    return NextResponse.json({ message: '결제 검증 및 요금제 적용 완료' });
  } catch (error: unknown) {
    console.error('Verify error:', error);
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'Already processed') {
      return NextResponse.json({ message: '이미 처리된 결제입니다.' });
    }
    return NextResponse.json({ error: `서버 내부 오류: ${msg || '알 수 없는 에러'}` }, { status: 500 });
  }
}
