import { getAdminDb } from '@/lib/firebase-admin';
import { FieldValue } from 'firebase-admin/firestore';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { readTokenState, writeGrant } from '@/services/tokens/tokenLedger';
import { expiresAtFor } from '@/lib/tokens/tokenPolicy';
import { buildActiveModules } from '@/lib/billing/activateModules';
import { toPurchasedModules } from '@/lib/billing/purchasedModules';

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

export async function processSubscriptionPayment({
  pendingData,
  paymentData,
  paymentId,
  amountPaid,
  endDate,
  nextPaymentId,
}: SubscriptionProcessParams): Promise<void> {
  const { company_code, planType, uid, selectedPlan } = pendingData;

  let newPlanType = planType || 'BASIC';
  if (newPlanType === 'BASIC') newPlanType = 'COMPANY_5';
  if (newPlanType === 'PRO') newPlanType = 'COMPANY_10';
  if (newPlanType === 'PREMIUM') newPlanType = 'COMPANY_15';

  const now = new Date();
  const isRenewal = pendingData?.isRenewal;

  await getAdminDb().runTransaction(async (transaction) => {
    const cRef = getAdminDb().collection('Companies').doc(company_code);
    const uRef = getAdminDb().collection('Users').doc(uid);
    const paymentRef = getAdminDb().collection('payments').doc(paymentId);

    const processedPaymentRef = cRef.collection('processedPayments').doc(paymentId);
    const processedDoc = await transaction.get(processedPaymentRef);
    if (processedDoc.exists) {
      throw new Error('Already processed');
    }

    if (!isRenewal) {
      const pRef = getAdminDb().collection('PendingPayments').doc(paymentId);
      const pDoc = await transaction.get(pRef);
      if (pDoc.data()?.status === 'SUCCESS') {
        throw new Error('Already processed');
      }
      transaction.update(pRef, { status: 'SUCCESS', verifiedAt: now, verifiedBy: 'webhook' });
    }

    transaction.set(processedPaymentRef, { paymentId, processedAt: now, amount: amountPaid });

    const companyUpdateData: Record<string, unknown> = {
      planType: newPlanType,
      subscriptionStatus: 'ACTIVE',
      subscription_end_date: endDate,
      billingCycle: 'MONTHLY',
      auto_renew: true,
      updated_at: now,
    };
    if (typeof selectedPlan === 'number') companyUpdateData.maxStaff = selectedPlan;
    if (!isRenewal && pendingData?.selectedModules) {
      companyUpdateData.activeModules = buildActiveModules(pendingData.selectedModules, now.toISOString());
    }
    if (nextPaymentId) companyUpdateData.next_payment_id = nextPaymentId;
    transaction.update(cRef, companyUpdateData);

    const userUpdateData: Record<string, unknown> = {
      planType: newPlanType,
      subscriptionStatus: 'ACTIVE',
      subscription_status: 'active',
      subscription_end_date: endDate,
      billingCycle: 'MONTHLY',
      auto_renew: true,
      updated_at: now,
    };
    if (typeof selectedPlan === 'number') userUpdateData.maxStaff = selectedPlan;
    transaction.update(uRef, userUpdateData);

    const paymentRecordData: Record<string, unknown> = {
      payment_id: paymentId,
      order_id: paymentId,
      user_id: uid,
      company_code,
      amount: amountPaid,
      plan_type: newPlanType,
      billing_cycle: 'MONTHLY',
      status: 'success',
      provider: 'portone_v2_webhook',
      is_renewal: isRenewal || false,
      portone_data: paymentData,
      created_at: now,
    };
    if (!isRenewal && pendingData?.selectedModules) {
      paymentRecordData.purchased_modules = toPurchasedModules(pendingData.selectedModules);
    }
    transaction.set(paymentRef, paymentRecordData);
  });
}

export async function scheduleNextRecurringPayment({
  nextPaymentId,
  billingKey,
  planType,
  amountPaid,
  uid,
  endDate,
  portoneSecret,
}: {
  nextPaymentId: string;
  billingKey: string;
  planType: string;
  amountPaid: number;
  uid: string;
  endDate: Date;
  portoneSecret: string;
}): Promise<void> {
  try {
    await fetchWithTimeout(`https://api.portone.io/payments/${nextPaymentId}/schedule`, {
      method: 'POST',
      headers: { 'Authorization': `PortOne ${portoneSecret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        payment: {
          billingKey,
          orderName: `코빌원 ${planType} 월간 정기구독 (자동연장)`,
          amount: { total: amountPaid },
          currency: 'KRW',
          customer: { id: uid },
        },
        timeToPay: endDate.toISOString(),
      }),
    }, 10000);
  } catch (err) {
    console.error('Failed to schedule next payment in webhook:', err);
  }
}
