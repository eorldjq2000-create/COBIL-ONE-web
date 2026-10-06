import { Firestore } from 'firebase-admin/firestore';
import { isAutoPayReady } from '@/lib/billing/autoPayFlag';
import { getBillingPolicy } from '@/lib/billing/billingPolicy';
import { toKstDateString } from '@/lib/kst';
import { calculateExpectedRenewalAmount } from '@/lib/billing/monthlyPrice';
import { shouldSendPriceNotice, shouldSendPreNotice } from '@/lib/billing/renewalPlan';
import { processInflightCleanup, processDueRenewal, sendOwnerNotification } from './renewalCharge';

export async function billingDaily(db?: Firestore): Promise<{ success: boolean; processedCount?: number; skipped?: string }> {
  if (!(await isAutoPayReady())) {
    return { success: true, processedCount: 0, skipped: 'FEATURE_FLAG_DISABLED' };
  }

  let firestore = db;
  if (!firestore) {
    const { getAdminDb } = await import('@/lib/firebase-admin');
    firestore = getAdminDb();
  }

  const policy = await getBillingPolicy(firestore);
  const now = new Date();
  const today = toKstDateString(now);
  const startTime = Date.now();
  let pgCalls = 0;

  // ponytail: 자동결제 회사 500곳 초과 시 복합 인덱스(auto_pay+next_charge_on)로
  const snap = await firestore.collection('Companies').where('billing.auto_pay', '==', true).limit(500).get();
  if (snap.empty) return { success: true, processedCount: 0 };

  const sortedDocs = [...snap.docs].sort((a, b) => {
    const na = a.data()?.billing?.next_charge_on || '9999-99-99';
    const nb = b.data()?.billing?.next_charge_on || '9999-99-99';
    return na.localeCompare(nb);
  });

  const pricingSnap = await firestore.collection('SystemConfig').doc('Pricing').get();
  const pricingCfg = pricingSnap.data() || {};
  let processedCount = 0;

  for (const doc of sortedDocs) {
    const cc = doc.id;
    const compRef = firestore.collection('Companies').doc(cc);
    let cData = doc.data() || {};

    // 1. 정리 (Inflight cleanup)
    const cleanupRes = await processInflightCleanup(cc, cData, policy, now, firestore);
    if (cleanupRes?.handled === 'INFLIGHT_APPLIED' || cleanupRes?.handled === 'INFLIGHT_FAILED') {
      const freshSnap = await compRef.get();
      cData = freshSnap.data() || {};
    }

    // 2. 결제 (Renewal charge with budget check: 25초, 10건 PG 호출)
    const canCharge = (Date.now() - startTime < 25000) && (pgCalls < 10);
    if (canCharge) {
      const chargeRes = await processDueRenewal(cc, cData, policy, today, now, firestore);
      if (chargeRes?.pgCalled) pgCalls++;
      if (chargeRes?.handled === 'PAID' || chargeRes?.handled === 'CHARGED_CREDITS') {
        const freshSnap = await compRef.get();
        cData = freshSnap.data() || {};
      }
    }

    // 3. 사전 안내 및 가격 고지 (결제 반영 뒤의 next_charge_on 기준)
    const billing = cData.billing || {};
    const nextOn = billing.next_charge_on;
    if (nextOn && typeof nextOn === 'string' && billing.auto_pay === true) {
      // 가격 고지 (정확히 30일 전)
      const currentPrice = calculateExpectedRenewalAmount(cData, pricingCfg);
      const lockedPrice = Number(billing.locked_amount ?? currentPrice);
      const noticeSnap = await compRef.collection('PriceNotices').doc(nextOn).get();
      const existingNotice = noticeSnap.exists ? noticeSnap.data() : null;

      if (shouldSendPriceNotice(today, nextOn, currentPrice, lockedPrice, existingNotice)) {
        await compRef.collection('PriceNotices').doc(nextOn).set({
          target_charge_on: nextOn, sent_on: today, from_amount: lockedPrice, to_amount: currentPrice,
          status: 'PENDING', text_version: 'v1', created_at: now,
        });
        await sendOwnerNotification(cc, billing.consent_uid, {
          title: '정기구독 요금 변경 안내',
          message: `${nextOn} 결제일부터 월 구독료가 ${currentPrice.toLocaleString()}원으로 변경될 예정입니다. 설정에서 동의 여부를 확인해 주세요.`,
          type: 'INFO',
        }, firestore);
      }

      // 사전 안내 (7일 전)
      if (shouldSendPreNotice(today, nextOn, policy.pre_notice_days, billing.pre_notice_for)) {
        await sendOwnerNotification(cc, billing.consent_uid, {
          title: '정기구독 결제 예정 안내', message: `${nextOn}에 정기결제가 진행될 예정입니다.`, type: 'INFO',
        }, firestore);
        await compRef.update({ 'billing.pre_notice_for': nextOn });
      }
    }

    processedCount++;
  }

  return { success: true, processedCount };
}
