import { adminDb } from '@/lib/firebase-admin';
import {
  MonthlyRevenueSnapshot,
  CompanyRevenueRecord,
  PaymentRecord,
  RefundRecord,
  PricingTable,
} from './types';
import {
  getKstMonthRange,
  getPreviousYearMonth,
  calculateCompanyMrr,
  calculateMonthlyNetRevenue,
  calculateMrrMovement,
  calculateChurnRate,
  calculateTrialConversion,
  calculateModuleBreakdown,
} from './metrics';

export const ADMIN_METRICS_COLLECTION = 'AdminMetrics';

export function getMonthlyDocId(yearMonth: string): string {
  return `monthly_${yearMonth.replace(/[-_]/g, '')}`;
}

export async function getMonthlySnapshot(yearMonth: string): Promise<MonthlyRevenueSnapshot | null> {
  const snap = await adminDb.collection(ADMIN_METRICS_COLLECTION).doc(getMonthlyDocId(yearMonth)).get();
  return snap.exists ? (snap.data() as MonthlyRevenueSnapshot) : null;
}

export async function saveMonthlySnapshot(snapshot: MonthlyRevenueSnapshot, force = false): Promise<boolean> {
  const docRef = adminDb.collection(ADMIN_METRICS_COLLECTION).doc(getMonthlyDocId(snapshot.month));
  const existing = await docRef.get();
  if (existing.exists && existing.data()?.is_finalized === true && !force) return false;
  await docRef.set(snapshot, { merge: true });
  return true;
}

export async function computeMonthlySnapshotFromDb(yearMonth: string): Promise<MonthlyRevenueSnapshot> {
  const range = getKstMonthRange(yearMonth);
  let pricing: PricingTable | undefined;
  try {
    const pSnap = await adminDb.collection('SystemConfig').doc('Pricing').get();
    if (pSnap.exists) pricing = pSnap.data() as PricingTable;
  } catch {}

  const companiesSnap = await adminDb.collection('Companies').get();
  const currentCompanies: CompanyRevenueRecord[] = [];
  const currMrrMap = new Map<string, number>();
  let activeCompaniesCount = 0;

  companiesSnap.forEach((doc) => {
    const d = doc.data();
    const comp: CompanyRevenueRecord = {
      company_code: doc.id,
      company_name: d.company_name || d.name,
      status: d.status,
      subscriptionStatus: d.subscriptionStatus || 'EXPIRED',
      billingCycle: d.billingCycle || d.billing_cycle || 'MONTHLY',
      activeModules: d.activeModules || d.purchased_modules,
      moduleSeats: d.moduleSeats,
      trial_ends_at: d.trial_ends_at,
      subscription_end_date: d.subscription_end_date,
      first_paid_at: d.first_paid_at,
    };
    currentCompanies.push(comp);
    if (comp.subscriptionStatus === 'ACTIVE') {
      activeCompaniesCount += 1;
      currMrrMap.set(comp.company_code, calculateCompanyMrr(comp, pricing));
    }
  });

  const prevSnapshot = await getMonthlySnapshot(getPreviousYearMonth(range.yearMonth));
  const prevActiveCount = prevSnapshot?.active_companies_count || 0;

  const [paymentsSnap, refundsSnap] = await Promise.all([
    adminDb.collection('payments').get(),
    adminDb.collection('subscription_refunds').get().catch(() => ({ docs: [] } as any)),
  ]);

  const payments: PaymentRecord[] = paymentsSnap.docs.map((doc) => {
    const d = doc.data();
    return {
      payment_id: doc.id,
      company_code: d.company_code,
      user_id: d.user_id,
      amount: Number(d.amount) || 0,
      status: d.status,
      paid_at: d.paid_at || d.created_at,
      created_at: d.created_at,
      purchased_modules: d.purchased_modules,
    };
  });

  const refunds: RefundRecord[] = refundsSnap.docs.map((doc: any) => {
    const d = doc.data();
    return {
      refund_id: doc.id,
      payment_id: d.payment_id,
      company_code: d.company_code,
      amount: Number(d.refund_amount || d.amount) || 0,
      status: d.status,
      refunded_at: d.approved_at || d.processed_at || d.created_at,
      created_at: d.created_at,
    };
  });

  const rev = calculateMonthlyNetRevenue(payments, refunds, range);
  const movement = calculateMrrMovement(new Map<string, number>(), currMrrMap);
  const churnRate = calculateChurnRate(movement.churned_mrr > 0 ? 1 : 0, prevActiveCount);
  const trialConv = calculateTrialConversion(currentCompanies, range);
  const modBreakdown = calculateModuleBreakdown(payments, currentCompanies, pricing, range);

  let totalMrr = 0;
  for (const m of currMrrMap.values()) totalMrr += m;

  const nowIso = new Date().toISOString();
  const currentKstMonth = getKstMonthRange(new Date()).yearMonth;
  const isPastMonth = Number(range.yearMonth) < Number(currentKstMonth);

  return {
    month: range.yearMonth,
    mrr: totalMrr,
    arr: totalMrr * 12,
    net_revenue: rev.net_revenue,
    gross_revenue: rev.gross_revenue,
    refund_amount: rev.refund_amount,
    refund_count: rev.refund_count,
    new_mrr: movement.new_mrr,
    expansion_mrr: movement.expansion_mrr,
    contraction_mrr: movement.contraction_mrr,
    churned_mrr: movement.churned_mrr,
    net_new_mrr: movement.net_new_mrr,
    active_companies_count: activeCompaniesCount,
    churned_companies_count: movement.churned_mrr > 0 ? 1 : 0,
    churn_rate: churnRate,
    trial_ended_count: trialConv.trial_ended_count,
    trial_converted_count: trialConv.trial_converted_count,
    trial_conversion_rate: trialConv.trial_conversion_rate,
    module_breakdown: modBreakdown,
    is_finalized: isPastMonth,
    finalized_at: isPastMonth ? nowIso : null,
    updated_at: nowIso,
    computed_at: nowIso,
  };
}

export async function getRecentMonthlySnapshots(monthsCount = 12): Promise<MonthlyRevenueSnapshot[]> {
  let ym = getKstMonthRange(new Date()).yearMonth;
  const months: string[] = [];
  for (let i = 0; i < monthsCount; i++) {
    months.unshift(ym);
    ym = getPreviousYearMonth(ym);
  }

  const results: MonthlyRevenueSnapshot[] = [];
  for (const m of months) {
    const snap = await getMonthlySnapshot(m);
    if (snap) {
      results.push(snap);
    } else {
      const computed = await computeMonthlySnapshotFromDb(m);
      await saveMonthlySnapshot(computed, false);
      results.push(computed);
    }
  }
  return results;
}
