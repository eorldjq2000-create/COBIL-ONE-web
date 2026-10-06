import { Firestore } from 'firebase-admin/firestore';
import { BillingPolicy } from '@/lib/billing/billingPolicy';
import { applyRenewalPayment } from '@/lib/billing/applyRenewalPayment';
import { getPayment } from '@/lib/billing/portoneBilling';
import { NotificationTriggerService } from '../notification-trigger.service';

export async function resolveBillingOwnerUid(company_code: string, consentUid?: string, db?: Firestore): Promise<string | null> {
  if (consentUid && typeof consentUid === 'string' && consentUid.trim()) return consentUid.trim();
  if (!db) return null;
  const snap = await db.collection('Users').where('company_code', '==', company_code).where('role', '==', 'master').limit(1).get();
  return !snap.empty ? snap.docs[0].id : null;
}

export async function sendOwnerNotification(
  company_code: string,
  consentUid: string | undefined,
  payload: { title: string; message: string; type: 'INFO' | 'WARNING' | 'ERROR' | 'SUCCESS' },
  db: Firestore
): Promise<void> {
  const uid = await resolveBillingOwnerUid(company_code, consentUid, db);
  if (uid) await NotificationTriggerService.sendNotification(company_code, { ...payload, recipients: [uid] });
}

export async function markPendingPaymentFailed(db: Firestore, paymentId: string, failureCode: string, now: Date): Promise<void> {
  await db.collection('PendingPayments').doc(paymentId).update({
    status: 'FAILED', failure_code: failureCode, updated_at: now,
  });
}

export async function handleInflightFailure(
  company_code: string, inflightId: string, companyData: Record<string, any>,
  failureCode: string, policy: BillingPolicy, now: Date, db: Firestore
): Promise<void> {
  const billing = companyData.billing || {};
  const attempt = Number(billing.attempt || 1);
  const isLast = attempt >= policy.renewal_max_attempts;
  const companyRef = db.collection('Companies').doc(company_code);
  const upd: Record<string, unknown> = {
    'billing.inflight_payment_id': null, 'billing.status': isLast ? 'ENDED' : 'PAST_DUE',
    'billing.last_failure': { code: 'FAILED', at: now }, 'billing.updated_at': now,
  };
  if (isLast) { upd['billing.end_reason'] = 'PAYMENT_FAILED'; upd['billing.auto_pay'] = false; }
  await companyRef.update(upd);
  await markPendingPaymentFailed(db, inflightId, failureCode, now);
  await sendOwnerNotification(company_code, billing.consent_uid, {
    title: isLast ? '정기결제 최종 실패' : '정기결제 실패',
    message: isLast ? '정기결제가 최종 실패하여 자동결제가 종료되었습니다.' : '정기결제에 실패하여 내일 다시 시도됩니다.',
    type: isLast ? 'ERROR' : 'WARNING',
  }, db);
}

export async function processInflightCleanup(
  company_code: string, companyData: Record<string, any>, policy: BillingPolicy, now: Date, db: Firestore
): Promise<{ handled: string } | null> {
  const billing = companyData.billing || {};
  const inflightId = billing.inflight_payment_id;
  if (!inflightId) return null;
  const res = await getPayment(inflightId);
  if (res.ok && res.data?.status === 'PAID') {
    const pendingSnap = await db.collection('PendingPayments').doc(inflightId).get();
    const pendingData = pendingSnap.data() || {};
    await db.runTransaction(async (tx) => {
      await applyRenewalPayment({
        db, tx, paymentId: inflightId, pendingData: { ...pendingData, charge_kind: 'RENEWAL' },
        now, actualPayment: res.data, provider: 'portone_v2',
      });
    });
    return { handled: 'INFLIGHT_APPLIED' };
  }
  if ((res.ok && (res.data?.status === 'FAILED' || res.data?.status === 'CANCELLED')) || (!res.ok && res.error !== 'UNKNOWN')) {
    const failureCode = res.ok ? (res.data?.status || 'FAILED') : res.error;
    await handleInflightFailure(company_code, inflightId, companyData, failureCode, policy, now, db);
    return { handled: 'INFLIGHT_FAILED' };
  }
  return { handled: 'INFLIGHT_KEPT' };
}

export async function handleDeclinedOutcome(
  company_code: string, paymentId: string, billing: Record<string, any>,
  attempt: number, policy: BillingPolicy, now: Date, db: Firestore
): Promise<void> {
  const isLast = attempt >= policy.renewal_max_attempts;
  const companyRef = db.collection('Companies').doc(company_code);
  const upd: Record<string, unknown> = {
    'billing.inflight_payment_id': null, 'billing.status': isLast ? 'ENDED' : 'PAST_DUE',
    'billing.last_failure': { code: 'DECLINED', at: now }, 'billing.updated_at': now,
  };
  if (isLast) { upd['billing.end_reason'] = 'PAYMENT_FAILED'; upd['billing.auto_pay'] = false; }
  await companyRef.update(upd);
  await markPendingPaymentFailed(db, paymentId, 'DECLINED', now);
  await sendOwnerNotification(company_code, billing.consent_uid, {
    title: isLast ? '정기결제 최종 실패' : '정기결제 실패 안내',
    message: isLast ? '정기결제가 최종 실패하여 자동결제가 종료되었습니다.' : `카드 결제가 거절되었습니다. 내일 재시도됩니다. (${attempt}/${policy.renewal_max_attempts})`,
    type: isLast ? 'ERROR' : 'WARNING',
  }, db);
}

export async function handleKeyInvalidOutcome(
  company_code: string, paymentId: string, billing: Record<string, any>, now: Date, db: Firestore, message?: string
): Promise<void> {
  const companyRef = db.collection('Companies').doc(company_code);
  await companyRef.update({
    'billing.status': 'ENDED', 'billing.end_reason': 'KEY_INVALID',
    'billing.auto_pay': false, 'billing.inflight_payment_id': null, 'billing.updated_at': now,
  });
  await markPendingPaymentFailed(db, paymentId, 'KEY_INVALID', now);
  await sendOwnerNotification(company_code, billing.consent_uid, {
    title: '자동결제 종료', message: message || '등록된 카드가 유효하지 않아 자동결제가 종료되었습니다.', type: 'ERROR',
  }, db);
}
