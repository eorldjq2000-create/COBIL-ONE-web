import { getAdminDb } from '@/lib/firebase-admin';

export async function recordSuspectPaymentDlq(
  paymentId: string,
  error: string,
  paymentData: any,
  pendingData: any,
): Promise<void> {
  const dlqDocId = `suspect_${paymentId}_${error}`;
  try {
    await getAdminDb().collection('System_DLQ').doc(dlqDocId).create({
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
    });
  } catch (err: any) {
    const isExists = err?.code === 6 || err?.code === 'already-exists' || String(err?.message).includes('ALREADY_EXISTS');
    if (isExists) {
      return;
    }
    console.error(`[recordSuspectPaymentDlq] System_DLQ create failed for ${dlqDocId}:`, err);
    throw err;
  }
}
