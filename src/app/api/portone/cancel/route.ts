import { NextRequest, NextResponse } from 'next/server';
import { getAdminDb } from '@/lib/firebase-admin';
import { verifyUser } from '@/lib/api-auth';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { apiError } from '@/lib/apiErrorResponse';

export async function POST(request: NextRequest) {
  try {
    const auth = await verifyUser(request);
    if (auth.error || !auth.userData) {
      return NextResponse.json({ error: auth.error || 'Unauthorized' }, { status: auth.status || 401 });
    }

    if (auth.userData.role !== 'master') {
      return NextResponse.json({ error: 'MASTER_ONLY' }, { status: 403 });
    }

    const uid = auth.uid;
    const company_code = auth.userData.company_code;
    if (!company_code) {
      return NextResponse.json({ error: 'No company associated' }, { status: 400 });
    }

    const body = await request.json().catch(() => ({}));
    const { paymentId, amount, reason, modId } = body || {};

    if (!paymentId || !amount) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 });
    }

    const portoneSecret = process.env.PORTONE_API_SECRET;
    if (!portoneSecret) {
      return NextResponse.json({ error: 'PortOne Secret not configured' }, { status: 500 });
    }

    const adminDb = getAdminDb();
    const paymentRef = adminDb.collection('payments').doc(paymentId);

    // 1. 잠금 (Firestore 트랜잭션, payments/{paymentId} 문서)
    try {
      await adminDb.runTransaction(async (transaction) => {
        const paymentRecordSnap = await transaction.get(paymentRef);
        if (!paymentRecordSnap.exists) {
          const err: any = new Error('해당 결제 내역을 찾을 수 없습니다.');
          err.status = 404;
          throw err;
        }

        const paymentRecord = paymentRecordSnap.data()!;
        if (paymentRecord.company_code !== company_code) {
          const err: any = new Error('이 결제 건에 대한 권한이 없습니다.');
          err.status = 403;
          throw err;
        }

        if (Number(amount) > Number(paymentRecord.amount)) {
          const err: any = new Error('취소 요청 금액이 실제 결제 금액을 초과할 수 없습니다.');
          err.status = 400;
          throw err;
        }

        const refundStatus = paymentRecord.refund_status;
        if (refundStatus === 'PROCESSING' || refundStatus === 'REFUNDED') {
          const err: any = new Error('REFUND_IN_PROGRESS_OR_DONE');
          err.status = 409;
          throw err;
        }

        // 없음 또는 'FAILED' -> 'PROCESSING' 잠금 기록 커밋
        transaction.update(paymentRef, {
          refund_status: 'PROCESSING',
          refund_requested_at: new Date().toISOString(),
          refund_requested_by: uid,
        });
      });
    } catch (txErr: any) {
      if (txErr.status) {
        return NextResponse.json({ error: txErr.message }, { status: txErr.status });
      }
      throw txErr;
    }

    // 2. 트랜잭션이 끝난 뒤에만 PortOne 취소 호출
    let response: Response;
    let data: any;
    try {
      response = await fetchWithTimeout(`https://api.portone.io/payments/${paymentId}/cancel`, {
        method: 'POST',
        headers: {
          'Authorization': `PortOne ${portoneSecret}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: amount,
          reason: reason || '구독 중도 해지 (사용일수 및 위약금 차감)',
          requester: 'customer',
        }),
      }, 10000);

      data = await response.json().catch(() => ({}));
    } catch (fetchErr: any) {
      console.error('PortOne Cancel Fetch Exception:', fetchErr);
      await paymentRef.update({
        refund_status: 'FAILED',
        refund_failed_at: new Date().toISOString(),
      }).catch((updateErr) => console.error('Failed to update refund_status to FAILED:', updateErr));

      return NextResponse.json({ error: 'PAYMENT_CANCEL_FAILED' }, { status: 502 });
    }

    if (!response.ok) {
      console.error('PortOne Cancel Failed:', data);
      await paymentRef.update({
        refund_status: 'FAILED',
        refund_failed_at: new Date().toISOString(),
      }).catch((updateErr) => console.error('Failed to update refund_status to FAILED:', updateErr));

      return NextResponse.json({ error: 'PAYMENT_CANCEL_FAILED' }, { status: 502 });
    }

    // 3. PortOne 성공 -> 결제 문서 refund_status: 'REFUNDED', refunded_at, refunded_amount
    await paymentRef.update({
      refund_status: 'REFUNDED',
      refunded_at: new Date().toISOString(),
      refunded_amount: amount,
    });

    // 기존 모듈 회수 업데이트 (현재 로직 유지)
    if (modId) {
      const companyRef = adminDb.collection('Companies').doc(company_code);
      const userRef = adminDb.collection('Users').doc(uid);

      const updateData = {
        [`activeModules.${modId}.status`]: 'EXPIRED',
        [`activeModules.${modId}.cancelledAt`]: new Date(),
        [`activeModules.${modId}.refundAmount`]: amount,
      };

      await companyRef.update(updateData);
      await userRef.update(updateData);
    }

    return NextResponse.json({ success: true, message: 'Successfully cancelled and refunded', data }, { status: 200 });

  } catch (error: any) {
    return apiError(error);
  }
}
