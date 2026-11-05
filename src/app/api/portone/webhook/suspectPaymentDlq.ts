import { getAdminDb } from '@/lib/firebase-admin';

export async function recordSuspectPaymentDlq(
  paymentId: string,
  error: string,
  paymentData: any,
  pendingData: any,
): Promise<void> {
  try {
    const dlqDocId = `suspect_${paymentId}_${error}`;
    await getAdminDb().collection('System_DLQ').doc(dlqDocId).set({
      resolved: false,
      created_at: new Date(),
      updated_at: new Date(),
      source: 'PORTONE_WEBHOOK_SUSPECT_PAYMENT',
      original_collection: 'PendingPayments',
      payment_id: paymentId,
      company_code: pendingData?.company_code || null,
      uid: paymentData?.customer?.id || pendingData?.uid || null,
      error_reason: error,
      reason: error,
      status: 'SUSPECT_REVIEW_REQUIRED',
      payload: { paymentData, pendingData },
    }, { merge: true });
  } catch {
    // DLQ 기록 실패 시에도 결제 검증 흐름 방해 방지
  }
}
