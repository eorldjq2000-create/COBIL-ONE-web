import { Firestore, FieldValue } from 'firebase-admin/firestore';
import { BillingPolicy } from '@/lib/billing/billingPolicy';
import { planRenewalCharge, renewalPaymentId } from '@/lib/billing/renewalPlan';
import { calculateExpectedRenewalAmount } from '@/lib/billing/monthlyPrice';
import { applyRenewalPayment } from '@/lib/billing/applyRenewalPayment';
import { payWithBillingKey, getPayment } from '@/lib/billing/portoneBilling';
import { NotificationTriggerService } from '../notification-trigger.service';

export async function resolveBillingOwnerUid(company_code: string, consentUid?: string, db?: Firestore): Promise<string | null> {
  if (consentUid && typeof consentUid === 'string' && consentUid.trim()) return consentUid.trim();
  if (!db) return null;
  const snap = await db.collection('Users').where('company_code', '==', company_code).where('role', '==', 'master').limit(1).get();
  return !snap.empty ? snap.docs[0].id : null;
}

export async function sendOwnerNotification(company_code: string, consentUid: string | undefined, payload: { title: string; message: string; type: 'INFO' | 'WARNING' | 'ERROR' | 'SUCCESS' }, db: Firestore) {
  const uid = await resolveBillingOwnerUid(company_code, consentUid, db);
  if (uid) await NotificationTriggerService.sendNotification(company_code, { ...payload, recipients: [uid] });
}

export async function processInflightCleanup(company_code: string, companyData: Record<string, any>, policy: BillingPolicy, now: Date, db: Firestore): Promise<{ handled: string } | null> {
  const billing = companyData.billing || {};
  const inflightId = billing.inflight_payment_id;
  if (!inflightId) return null;

  const res = await getPayment(inflightId);
  const companyRef = db.collection('Companies').doc(company_code);

  if (res.ok && res.data?.status === 'PAID') {
    const pendingSnap = await db.collection('PendingPayments').doc(inflightId).get();
    const pendingData = pendingSnap.data() || {};
    await db.runTransaction(async (tx) => {
      await applyRenewalPayment({ db, tx, paymentId: inflightId, pendingData: { ...pendingData, charge_kind: 'RENEWAL' }, now, actualPayment: res.data, provider: 'portone_v2' });
    });
    return { handled: 'INFLIGHT_APPLIED' };
  }

  if ((res.ok && (res.data?.status === 'FAILED' || res.data?.status === 'CANCELLED')) || (!res.ok && res.error !== 'UNKNOWN')) {
    const attempt = Number(billing.attempt || 1);
    const isLast = attempt >= policy.renewal_max_attempts;
    const upd: Record<string, unknown> = {
      'billing.inflight_payment_id': null, 'billing.status': isLast ? 'ENDED' : 'PAST_DUE',
      'billing.last_failure': { code: 'FAILED', at: now }, 'billing.updated_at': now,
    };
    if (isLast) { upd['billing.end_reason'] = 'PAYMENT_FAILED'; upd['billing.auto_pay'] = false; }
    await companyRef.update(upd);
    await sendOwnerNotification(company_code, billing.consent_uid, {
      title: isLast ? '정기결제 최종 실패' : '정기결제 실패', message: isLast ? '정기결제가 최종 실패하여 자동결제가 종료되었습니다.' : '정기결제에 실패하여 내일 다시 시도됩니다.', type: isLast ? 'ERROR' : 'WARNING',
    }, db);
    return { handled: 'INFLIGHT_FAILED' };
  }
  return { handled: 'INFLIGHT_KEPT' };
}

export async function processDueRenewal(company_code: string, companyData: Record<string, any>, policy: BillingPolicy, today: string, now: Date, db: Firestore): Promise<{ handled: string; pgCalled?: boolean }> {
  const billing = companyData.billing || {};
  if (billing.auto_pay !== true || !billing.next_charge_on || billing.next_charge_on > today) return { handled: 'SKIPPED' };
  if (billing.last_attempt_on === today || Number(billing.attempt || 0) >= policy.renewal_max_attempts) return { handled: 'SKIPPED' };

  const companyRef = db.collection('Companies').doc(company_code);
  const pricingSnap = await db.collection('SystemConfig').doc('Pricing').get();
  const currentPrice = calculateExpectedRenewalAmount(companyData, pricingSnap.data() || {});
  const lockedPrice = Number(billing.locked_amount ?? currentPrice);
  const noticeSnap = await companyRef.collection('PriceNotices').doc(billing.next_charge_on).get();
  const noticeData = noticeSnap.exists ? (noticeSnap.data() as any) : null;
  const plan = planRenewalCharge({ locked: lockedPrice, current: currentPrice, notice: noticeData, chargeOn: billing.next_charge_on });

  if (plan.action === 'END_NO_CONSENT') {
    await companyRef.update({
      'billing.status': 'ENDED', 'billing.end_reason': 'NO_PRICE_CONSENT', 'billing.auto_pay': false, 'billing.next_charge_on': FieldValue.delete(), 'billing.updated_at': now,
    });
    await sendOwnerNotification(company_code, billing.consent_uid, { title: '정기결제 종료', message: '구독료 인상 미동의로 인해 자동결제가 종료되었습니다.', type: 'WARNING' }, db);
    return { handled: 'END_NO_CONSENT' };
  }

  const credits = Number(companyData.serviceCredits || 0);
  const creditsApplied = Math.min(credits, plan.amount);
  const chargeAmount = plan.amount - creditsApplied;
  const periodKey = billing.next_charge_on.replace(/-/g, '');
  const attempt = Number(billing.attempt || 0) + 1;
  const paymentId = renewalPaymentId(company_code, periodKey, attempt);
  const selModules = Object.fromEntries(Object.entries(companyData.activeModules || {}).filter(([_, v]: any) => v?.status === 'ACTIVE').map(([k]) => [k, true]));

  await db.runTransaction(async (tx) => {
    const cDoc = await tx.get(companyRef);
    const b = cDoc.data()?.billing || {};
    if (!b.auto_pay || b.inflight_payment_id || b.last_attempt_on === today) throw new Error('Cannot preempt renewal');
    const pRef = db.collection('PendingPayments').doc(paymentId);
    if ((await tx.get(pRef)).exists) throw new Error('Pending payment already exists');

    tx.create(pRef, {
      company_code, uid: billing.consent_uid || companyData.master_uid || '',
      amount: chargeAmount, monthly_amount: plan.amount, credits_applied: creditsApplied,
      charge_kind: 'RENEWAL', isRenewal: true, period_key: periodKey, attempt,
      next_charge_lead_days: policy.renewal_lead_days, price_notice_target: noticeData ? billing.next_charge_on : null,
      status: 'PENDING', created_at: now, expires_at: new Date(now.getTime() + 10 * 60 * 1000), selectedModules: selModules,
    });
    tx.update(companyRef, {
      'billing.inflight_payment_id': paymentId, 'billing.attempt': attempt, 'billing.last_attempt_on': today, 'billing.period_key': periodKey,
    });
  });

  if (chargeAmount === 0) {
    await db.runTransaction(async (tx) => {
      await applyRenewalPayment({
        db, tx, paymentId, pendingData: {
          company_code, uid: billing.consent_uid || '', amount: 0, monthly_amount: plan.amount, credits_applied: creditsApplied,
          charge_kind: 'RENEWAL', pay_method: 'SERVICE_CREDITS', next_charge_lead_days: policy.renewal_lead_days,
          price_notice_target: noticeData ? billing.next_charge_on : null, selectedModules: selModules,
        }, now, provider: 'service_credits',
      });
    });
    await sendOwnerNotification(company_code, billing.consent_uid, { title: '정기구독 갱신 완료', message: '보유 크레딧으로 구독이 전액 결제되었습니다.', type: 'SUCCESS' }, db);
    return { handled: 'CHARGED_CREDITS' };
  }

  const privSnap = await companyRef.collection('Private').doc('billing').get();
  const priv = privSnap.data();
  if (!priv?.billing_key || priv?.status === 'DELETED') {
    await companyRef.update({ 'billing.status': 'ENDED', 'billing.end_reason': 'KEY_INVALID', 'billing.auto_pay': false, 'billing.inflight_payment_id': null });
    await sendOwnerNotification(company_code, billing.consent_uid, { title: '자동결제 종료', message: '유효한 결제 수단이 없어 정기결제가 종료되었습니다.', type: 'ERROR' }, db);
    return { handled: 'KEY_INVALID' };
  }

  const pgRes = await payWithBillingKey(paymentId, {
    billingKey: priv.billing_key, orderName: 'COBIL 정기구독 갱신', customerId: priv.customer_id || billing.consent_uid || '', amount: chargeAmount,
  });

  if (pgRes.ok || pgRes.error === 'ALREADY_PAID') {
    const getRes = await getPayment(paymentId);
    if (getRes.ok && getRes.data?.status === 'PAID') {
      await db.runTransaction(async (tx) => {
        await applyRenewalPayment({
          db, tx, paymentId, pendingData: {
            company_code, uid: billing.consent_uid || '', amount: chargeAmount, monthly_amount: plan.amount, credits_applied: creditsApplied,
            charge_kind: 'RENEWAL', next_charge_lead_days: policy.renewal_lead_days, price_notice_target: noticeData ? billing.next_charge_on : null,
            selectedModules: selModules,
          }, now, actualPayment: getRes.data, provider: 'portone_v2',
        });
      });
      await sendOwnerNotification(company_code, billing.consent_uid, { title: '정기구독 결제 완료', message: `정기구독이 정상 갱신되었습니다. (${chargeAmount.toLocaleString()}원)`, type: 'SUCCESS' }, db);
      return { handled: 'PAID', pgCalled: true };
    }
    return { handled: 'INFLIGHT_KEPT', pgCalled: true };
  }

  if (pgRes.error === 'DECLINED') {
    const isLast = attempt >= policy.renewal_max_attempts;
    const upd: Record<string, unknown> = {
      'billing.inflight_payment_id': null, 'billing.status': isLast ? 'ENDED' : 'PAST_DUE', 'billing.last_failure': { code: 'DECLINED', at: now },
    };
    if (isLast) { upd['billing.end_reason'] = 'PAYMENT_FAILED'; upd['billing.auto_pay'] = false; }
    await companyRef.update(upd);
    await sendOwnerNotification(company_code, billing.consent_uid, {
      title: isLast ? '정기결제 최종 실패' : '정기결제 실패 안내', message: isLast ? '정기결제가 최종 실패하여 자동결제가 종료되었습니다.' : `카드 결제가 거절되었습니다. 내일 재시도됩니다. (${attempt}/${policy.renewal_max_attempts})`, type: isLast ? 'ERROR' : 'WARNING',
    }, db);
    return { handled: 'DECLINED', pgCalled: true };
  }

  if (pgRes.error === 'KEY_INVALID') {
    await companyRef.update({ 'billing.status': 'ENDED', 'billing.end_reason': 'KEY_INVALID', 'billing.auto_pay': false, 'billing.inflight_payment_id': null });
    await sendOwnerNotification(company_code, billing.consent_uid, { title: '자동결제 종료', message: '등록된 카드가 유효하지 않아 자동결제가 종료되었습니다.', type: 'ERROR' }, db);
    return { handled: 'KEY_INVALID', pgCalled: true };
  }

  return { handled: 'INFLIGHT_KEPT', pgCalled: true };
}
