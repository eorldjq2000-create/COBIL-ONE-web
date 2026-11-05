import { resolvePendingEndDate } from '@/lib/billing/midTermProration';
import { NextResponse } from 'next/server';
import { apiError } from '@/lib/apiErrorResponse';
import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { verifyPortOneWebhookSignature } from './verify';
import { resolvePendingPayment } from './paymentResolver';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import {
  processAiTokenPurchase,
  processSubscriptionPayment,
} from './paymentProcessor';
import { kstEndOfDayAfter } from '@/lib/kst';

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const webhookId = request.headers.get('webhook-id');
    const webhookTimestamp = request.headers.get('webhook-timestamp');
    const webhookSignature = request.headers.get('webhook-signature');

    const portoneSecret = process.env.PORTONE_API_SECRET;
    const webhookSecret = process.env.PORTONE_WEBHOOK_SECRET;

    // 0. 웹훅 시크릿 및 서명 검증 (PortOne V2 Svix HMAC-SHA256)
    const verification = verifyPortOneWebhookSignature({
      webhookId,
      webhookTimestamp,
      webhookSignature,
      rawBody,
      webhookSecret,
    });

    if (!verification.valid) {
      return NextResponse.json(
        { error: verification.error || 'Invalid webhook signature' },
        { status: verification.status || 401 }
      );
    }

    let body: any;
    try {
      body = JSON.parse(rawBody);
    } catch {
      return NextResponse.json({ error: 'Invalid JSON payload' }, { status: 400 });
    }

    // 0-1. Transaction.Cancelled 처리: 서명 검증 후 System_DLQ에 pgcancel_{paymentId}로 멱등 기록 (자동 해지는 안 함)
    if (body?.type === 'Transaction.Cancelled' || body?.status === 'Cancelled' || body?.status === 'CANCELLED') {
      const cancelPaymentId = body?.data?.paymentId || body?.payment_id || body?.paymentId;
      if (!cancelPaymentId) {
        return NextResponse.json({ error: 'Missing paymentId in Cancelled webhook' }, { status: 400 });
      }

      const adminDb = getAdminDb();
      const dlqDocId = `pgcancel_${cancelPaymentId}`;
      const reason = body?.data?.cancellationReason || body?.cancellationReason || body?.reason || 'PG_CANCELLED';
      try {
        await adminDb.collection('System_DLQ').doc(dlqDocId).create({
          resolved: false,
          created_at: FieldValue.serverTimestamp(),
          updated_at: FieldValue.serverTimestamp(),
          source: 'PORTONE_WEBHOOK_TRANSACTION_CANCELLED',
          original_collection: 'payments',
          payment_id: cancelPaymentId,
          error_reason: reason,
          reason,
          payload: body,
          status: 'PENDING_REVIEW',
        });
      } catch (err: any) {
        const isExists = err?.code === 6 || err?.code === 'already-exists' || String(err?.message).includes('ALREADY_EXISTS');
        if (!isExists) throw err;
      }

      return NextResponse.json({
        success: true,
        message: 'Recorded pgcancel in System_DLQ',
        dlq_id: dlqDocId,
      }, { status: 200 });
    }

    let paymentId: string | undefined;
    if (body?.type === 'Transaction.Paid') {
      paymentId = body?.data?.paymentId;
    } else if (
      !body?.type &&
      (body?.payment_id || body?.paymentId) &&
      (body?.status === 'Paid' || body?.status === 'PAID')
    ) {
      paymentId = body.payment_id || body.paymentId;
    } else {
      return NextResponse.json({ message: 'Unhandled webhook type' }, { status: 200 });
    }

    if (!paymentId) {
      return NextResponse.json({ error: 'Missing paymentId in webhook' }, { status: 400 });
    }

    if (!portoneSecret) {
      console.error('PORTONE_API_SECRET is not set in environment variables');
      return NextResponse.json({ error: '서버 설정 오류' }, { status: 500 });
    }

    // 1. 포트원 결제 단건 조회 API 호출 (웹훅 데이터 위조 방지)
    const response = await fetchWithTimeout(`https://api.portone.io/payments/${paymentId}`, {
      method: 'GET',
      headers: {
        'Authorization': `PortOne ${portoneSecret}`,
        'Content-Type': 'application/json',
      },
    }, 10000);

    if (!response.ok) {
      return NextResponse.json({ error: 'Failed to verify payment with PortOne' }, { status: 400 });
    }

    const paymentData = await response.json();

    // 2. 결제 상태 확인
    if (paymentData.status !== 'PAID') {
      return NextResponse.json({ message: 'Not a paid transaction' }, { status: 200 });
    }

    const amountPaid = paymentData.amount.total;

    // 3. Firestore PendingPayments 조회 및 금액 비교
    const resolution = await resolvePendingPayment(paymentId, paymentData, amountPaid);
    if (resolution.earlyResponse) {
      return NextResponse.json({ message: resolution.earlyResponse.message }, { status: resolution.earlyResponse.status });
    }
    if (resolution.errorResponse) {
      return NextResponse.json({ error: resolution.errorResponse.error }, { status: resolution.errorResponse.status });
    }

    const pendingData = resolution.pendingData;

    // AI 토큰 충전 결제 처리 분기
    if (pendingData?.type === 'ai_token_purchase') {
      await processAiTokenPurchase(pendingData, paymentId);
      return NextResponse.json({ message: 'AI token purchase processed successfully' }, { status: 200 });
    }

    const resolvedEnd = resolvePendingEndDate(pendingData, Date.now());
    const endDate = resolvedEnd || kstEndOfDayAfter(new Date(), { months: 1 });

    // 4. Firestore 상태 업데이트 (트랜잭션)
    await processSubscriptionPayment({
      pendingData,
      paymentData,
      paymentId,
      amountPaid,
      endDate,
    });

    return NextResponse.json({ message: 'Webhook processed successfully' }, { status: 200 });

  } catch (error: any) {
    console.error('Webhook Processing Exception:', error);
    if (error.message === 'Already processed') {
      return NextResponse.json({ message: 'Already processed payment' }, { status: 200 });
    }
    if (error?.name === 'ActivationRejectedError') {
      return NextResponse.json({ message: '결제는 완료됐으나 개통할 수 없어 환불 예정입니다 — 고객센터 안내', code: error.code }, { status: 200 });
    }
    return apiError(error, '웹훅 처리 중 서버 오류가 발생했습니다.', 500);
  }
}
