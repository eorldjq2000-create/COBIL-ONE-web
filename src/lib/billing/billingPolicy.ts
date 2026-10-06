import { Firestore } from 'firebase-admin/firestore';

export const PRICE_NOTICE_DAYS = 30;
export const REFUND_WINDOW_DAYS = 7;

export const BILLING_POLICY_DEFAULTS = {
  renewal_lead_days: 1,
  renewal_max_attempts: 3,
  pre_notice_days: 7,
} as const;

export interface BillingPolicy {
  renewal_lead_days: number;
  renewal_max_attempts: number;
  pre_notice_days: number;
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isInteger(val)) return fallback;
  if (val < min || val > max) return fallback;
  return val;
}

export function clampBillingPolicy(raw?: Record<string, unknown> | null): BillingPolicy {
  return {
    renewal_lead_days: clampInt(raw?.renewal_lead_days, 0, 3, BILLING_POLICY_DEFAULTS.renewal_lead_days),
    renewal_max_attempts: clampInt(raw?.renewal_max_attempts, 1, 5, BILLING_POLICY_DEFAULTS.renewal_max_attempts),
    pre_notice_days: clampInt(raw?.pre_notice_days, 3, 14, BILLING_POLICY_DEFAULTS.pre_notice_days),
  };
}

export async function getBillingPolicy(db?: Firestore): Promise<BillingPolicy> {
  try {
    let firestore = db;
    if (!firestore) {
      const { getAdminDb } = await import('../firebase-admin');
      firestore = getAdminDb();
    }
    const snap = await firestore.collection('SystemConfig').doc('BillingPolicy').get();
    if (!snap.exists) return { ...BILLING_POLICY_DEFAULTS };
    return clampBillingPolicy(snap.data() as Record<string, unknown>);
  } catch {
    return { ...BILLING_POLICY_DEFAULTS };
  }
}
