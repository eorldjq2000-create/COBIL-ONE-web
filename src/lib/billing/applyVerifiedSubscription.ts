import { Firestore, Transaction } from 'firebase-admin/firestore';
import { resolvePendingEndDate } from './midTermProration';
import { computeRenewalEndDate, isSameModuleConfig } from './renewalEndDate';
import { kstEndOfDayAfter } from '../kst';
import { applySubscriptionPayment } from './applySubscriptionPayment';

export interface ApplyVerifiedSubscriptionParams {
  paymentId: string;
  company_code: string;
  pendingData: Record<string, unknown>;
  paymentData?: unknown;
  now: Date;
  provider?: string;
}

export async function applyVerifiedSubscriptionInTx(
  tx: Transaction,
  db: Firestore,
  params: ApplyVerifiedSubscriptionParams
) {
  const { paymentId, company_code, pendingData, paymentData, now, provider = 'portone_v2' } = params;

  const companyRef = db.collection('Companies').doc(company_code);
  const companySnap = await tx.get(companyRef);
  const companyData = companySnap.data() || {};

  const isRenewal = Boolean(pendingData.isRenewal);
  const isSameConfig = isSameModuleConfig(
    companyData,
    pendingData.selectedModules as Record<string, unknown>,
    pendingData.extra_seats as Record<string, unknown>
  );

  let endDate: Date;
  const keep = resolvePendingEndDate(pendingData, now.getTime());
  if (keep) {
    endDate = keep;
  } else if (isRenewal || isSameConfig) {
    const rawEnd = companyData.subscription_end_date;
    const currentEnd = rawEnd?.toDate ? rawEnd.toDate() : (rawEnd ? new Date(rawEnd) : null);
    endDate = computeRenewalEndDate(currentEnd, now, 1);
  } else {
    endDate = kstEndOfDayAfter(now, { months: 1 });
  }

  return applySubscriptionPayment({
    db,
    tx,
    paymentId,
    pendingData,
    now,
    endDate,
    isRenewal,
    actualPayment: paymentData,
    provider,
  });
}

export async function applyVerifiedSubscription(
  db: Firestore,
  params: ApplyVerifiedSubscriptionParams
) {
  return db.runTransaction(async (tx) => {
    return applyVerifiedSubscriptionInTx(tx, db, params);
  });
}
