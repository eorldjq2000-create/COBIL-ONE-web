import { getBillingConfig } from '@/config/billing';
import { FieldValue } from 'firebase-admin/firestore';
import { getAdminDb } from '@/lib/firebase-admin';
import { isBillingOwner } from '@/lib/billing/billingOwner';
import { isAutoPayReady } from '@/lib/billing/autoPayFlag';
import { BILLING_CONSENT_VERSION } from '@/lib/legal/policyVersions';
import { payWithBillingKey, getPayment, deleteBillingKey } from '@/lib/billing/portoneBilling';
import { validateSubscriptionPayment } from '@/lib/billing/paymentValidation';
import { applyVerifiedSubscriptionInTx } from '@/lib/billing/applyVerifiedSubscription';
import { resolvePendingEndDate } from '@/lib/billing/midTermProration';
import { computeRenewalEndDate, isSameModuleConfig } from '@/lib/billing/renewalEndDate';
import { kstEndOfDayAfter, kstDateStringAfterDays, toKstDate } from '@/lib/kst';

export interface AutoPayActivateParams {
  uid: string;
  company_code: string;
  userDocData: any;
  paymentId: string;
  billingKey: string;
  consent: { version: string; [key: string]: any };
  ip?: string;
  ua?: string;
}

export interface AutoPayActivateResult {
  status: number;
  data?: any;
  error?: string;
  message?: string;
}

export async function activateAutoPay(params: AutoPayActivateParams): Promise<AutoPayActivateResult> {
  const { uid, company_code, userDocData, paymentId, billingKey, consent, ip, ua } = params;

  if (!(await isAutoPayReady())) return { status: 503, error: 'SERVICE_UNAVAILABLE', message: '자동결제 기능이 준비 중입니다.' };
  if (!isBillingOwner(uid, userDocData)) return { status: 403, error: 'FORBIDDEN', message: '자동결제 관리 권한이 없습니다.' };
  if (consent?.version !== BILLING_CONSENT_VERSION) return { status: 400, error: 'INVALID_CONSENT_VERSION', message: '약관 동의 버전이 일치하지 않습니다.' };

  const db = getAdminDb();
  const pendingRef = db.collection('PendingPayments').doc(paymentId);
  const pendingSnap = await pendingRef.get();
  if (!pendingSnap.exists) return { status: 404, error: 'PENDING_NOT_FOUND', message: '결제 대기 문서를 찾을 수 없습니다.' };

  const pendingData = pendingSnap.data() || {};
  if (pendingData.type !== 'subscription') return { status: 400, error: 'INVALID_PAYMENT_TYPE', message: '정기구독 결제만 지원합니다.' };
  if (pendingData.status !== 'PENDING') return { status: 400, error: 'INVALID_STATUS', message: '대기 상태의 결제가 아닙니다.' };
  if (pendingData.amount_source !== 'server') return { status: 400, error: 'INVALID_AMOUNT_SOURCE', message: '서버 계산 금액이 아닙니다.' };
  if (pendingData.company_code !== company_code || pendingData.uid !== uid) return { status: 403, error: 'FORBIDDEN', message: '소유자가 일치하지 않습니다.' };

  const now = new Date();
  const expDate = toKstDate(pendingData.expires_at);
  if (expDate && now.getTime() > expDate.getTime()) return { status: 409, error: 'PAYMENT_EXPIRED', message: '만료된 결제입니다.' };

  try {
    await db.runTransaction(async (tx) => {
      const pSnap = await tx.get(pendingRef);
      if (!pSnap.exists) throw new Error('NOT_FOUND');
      const p = pSnap.data() || {};
      if (p.status !== 'PENDING') throw new Error('INVALID_STATUS');
      const reqAt = toKstDate(p.pg_requested_at);
      if (reqAt && now.getTime() - reqAt.getTime() < 10 * 60 * 1000) throw new Error('LEASE_LOCKED');
      tx.update(pendingRef, { pg_requested_at: now.toISOString() });
    });
  } catch (err: any) {
    if (err?.message === 'LEASE_LOCKED') return { status: 409, error: 'ANOTHER_PAYMENT_IN_PROGRESS', message: '다른 결제가 진행 중입니다.' };
    return { status: 400, error: 'LEASE_FAILED', message: '결제 선점에 실패했습니다.' };
  }

  const orderName = (pendingData.order_name as string) || getBillingConfig().activationOrderName;
  const billRes = await payWithBillingKey(paymentId, { billingKey, orderName, customerId: uid, amount: Number(pendingData.amount) });

  if (!billRes.ok && billRes.error !== 'ALREADY_PAID') {
    await pendingRef.update({ pg_requested_at: FieldValue.delete() }).catch(() => {});
    const errCode = (billRes.error === 'DECLINED' || billRes.error === 'KEY_INVALID') ? billRes.error : 'PG_PAYMENT_FAILED';
    const status = (billRes.error === 'DECLINED' || billRes.error === 'KEY_INVALID') ? 400 : 500;
    return { status, error: errCode, message: '결제가 거절되었거나 빌링키가 유효하지 않습니다.' };
  }

  const isAlreadyPaid = !billRes.ok && billRes.error === 'ALREADY_PAID';
  const payInfo = await getPayment(paymentId);
  if (!payInfo.ok || !payInfo.data) return { status: 500, error: 'PAYMENT_VERIFY_FAILED', message: '결제 내역 조회 실패' };
  const paymentData = payInfo.data;

  const valRes = validateSubscriptionPayment(pendingData, paymentData, { uid, company_code });
  if (!valRes.valid) return { status: valRes.status || 400, error: valRes.error || 'INVALID_PAYMENT', message: valRes.message };

  const companyRef = db.collection('Companies').doc(company_code);
  const privateBillingRef = companyRef.collection('Private').doc('billing');

  const txRes = await db.runTransaction(async (tx) => {
    const [privateBillingSnap, companySnap] = await Promise.all([tx.get(privateBillingRef), tx.get(companyRef)]);
    const companyData = companySnap.data() || {};
    const prevBilling = privateBillingSnap.exists ? privateBillingSnap.data() : null;

    const applyRes = await applyVerifiedSubscriptionInTx(tx, db, { paymentId, company_code, pendingData, paymentData, now, provider: 'portone_v2' });
    if (!applyRes.success) return { success: false, applyRes };

    if (!isAlreadyPaid) {
      const newBillingData: Record<string, any> = {
        billing_key: billingKey,
        status: 'ACTIVE',
        customer_id: uid,
        issued_at: now.toISOString(),
        registered_by: uid,
      };

      if (prevBilling?.status === 'ACTIVE' && prevBilling?.billing_key && prevBilling.billing_key !== billingKey) {
        newBillingData.previous = {
          billing_key: prevBilling.billing_key,
          status: 'REPLACED',
          replaced_at: now.toISOString(),
        };
      }

      tx.set(privateBillingRef, newBillingData);

      const lockedAmount = (pendingData.charge_kind === 'MID_TERM' || pendingData.isMidTerm)
        ? Number(pendingData.prorated_from_monthly ?? pendingData.amount)
        : (Number(pendingData.amount) + Number(pendingData.credits_applied || 0));

      let endDate: Date;
      const keep = resolvePendingEndDate(pendingData, now.getTime());
      if (keep) endDate = keep;
      else if (pendingData.isRenewal || isSameModuleConfig(companyData, pendingData.selectedModules as any, pendingData.extra_seats as any)) {
        const rawEnd = companyData.subscription_end_date;
        endDate = computeRenewalEndDate(rawEnd?.toDate ? rawEnd.toDate() : (rawEnd ? new Date(rawEnd) : null), now, 1);
      } else endDate = kstEndOfDayAfter(now, { months: 1 });

      const nextChargeOn = kstDateStringAfterDays(-1, endDate);
      const cardLabel = paymentData?.card_label || paymentData?.cardLabel || paymentData?.card?.name;

      tx.set(companyRef, {
        billing: {
          auto_pay: true, status: 'ACTIVE', locked_amount: lockedAmount, next_charge_on: nextChargeOn,
          consent_version: consent.version, consent_at: now.toISOString(), consent_uid: uid,
          ...(cardLabel ? { card_label: cardLabel } : {}),
        },
      }, { merge: true });

      tx.set(pendingRef, {
        billing_consent: { at: now.toISOString(), uid, ip: ip || null, ua: ua || null, version: consent.version, amount: pendingData.amount, next_charge_on: nextChargeOn },
      }, { merge: true });

      return { success: true, nextChargeOn };
    }

    return { success: true };
  });

  if (isAlreadyPaid) await deleteBillingKey(billingKey).catch(() => {});
  if (!txRes.success) {
    const r = (txRes as any).applyRes;
    return { status: 400, error: r?.code || 'APPLY_FAILED', message: r?.message || '구독 적용에 실패했습니다.' };
  }
  return {
    status: 200,
    data: {
      success: true,
      auto_pay_registered: !isAlreadyPaid,
      ...(!isAlreadyPaid ? { next_charge_on: (txRes as any).nextChargeOn } : {}),
    },
  };
}
