import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { readTokenState, writeGrant } from '@/services/tokens/tokenLedger';
import { expiresAtFor } from '@/lib/tokens/tokenPolicy';
import { applySubscriptionPayment } from '@/lib/billing/applySubscriptionPayment';

export async function processAiTokenPurchase(
  pendingData: any,
  paymentId: string
): Promise<void> {
  const { company_code, tokenAmount, uid, amount } = pendingData;
  const db = getAdminDb();
  const pendingRef = db.collection('PendingPayments').doc(paymentId);

  await db.runTransaction(async (transaction) => {
    const cRef = db.collection('Companies').doc(company_code);
    const processedPaymentRef = cRef.collection('processedPayments').doc(paymentId);
    const processedDoc = await transaction.get(processedPaymentRef);
    if (processedDoc.exists) return;

    const state = await readTokenState(transaction, db, company_code);

    transaction.set(pendingRef, { status: 'SUCCESS', processedAt: FieldValue.serverTimestamp() }, { merge: true });
    transaction.set(processedPaymentRef, { paymentId, type: 'ai_token_purchase', processedAt: FieldValue.serverTimestamp() });

    const now = new Date();
    writeGrant(
      transaction,
      db,
      state,
      {
        id: `PAY_${paymentId}`,
        kind: 'PAID',
        source: 'PURCHASE',
        granted: Number(tokenAmount),
        paid_won: Number(amount),
        purchased_at: now,
        expires_at: expiresAtFor('PAID', now),
        payment_id: paymentId,
      },
      {
        type: 'PURCHASE',
        description: '토큰 구매',
        uid: uid ?? null,
        ref: { type: 'PAYMENT', id: paymentId },
      }
    );
  });
}

export interface SubscriptionProcessParams {
  pendingData: any;
  paymentData: any;
  paymentId: string;
  amountPaid: number;
  endDate: Date;
  nextPaymentId?: string;
}

export class ActivationRejectedError extends Error {
  constructor(public code: string) { super(code); this.name = 'ActivationRejectedError'; }
}

export async function processSubscriptionPayment({
  pendingData,
  paymentData,
  paymentId,
  amountPaid,
  endDate,
  nextPaymentId,
}: SubscriptionProcessParams): Promise<void> {
  const isRenewal = Boolean(pendingData?.isRenewal);
  const now = new Date();

  const result = await getAdminDb().runTransaction((transaction) => applySubscriptionPayment({
    db: getAdminDb(),
    tx: transaction,
    paymentId,
    pendingData: isRenewal ? { ...pendingData, amount: amountPaid } : pendingData,
    now,
    endDate,
    isRenewal,
    actualPayment: paymentData,
    provider: 'portone_v2_webhook',
    nextPaymentId,
  }));

  if (!result.success) {
    throw new ActivationRejectedError(result.code || 'SUBSCRIPTION_ACTIVATION_FAILED');
  }
}
