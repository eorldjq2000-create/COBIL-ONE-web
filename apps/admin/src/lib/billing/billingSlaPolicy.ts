import {
  PRICE_NOTICE_DAYS,
  REFUND_WINDOW_DAYS,
  SlaTier,
  BillingPolicy,
  DEFAULT_BILLING_POLICY,
  validateBillingPolicy,
  clampBillingPolicy,
} from './billingPolicy';

export {
  PRICE_NOTICE_DAYS,
  REFUND_WINDOW_DAYS,
  type SlaTier,
  type BillingPolicy,
  DEFAULT_BILLING_POLICY,
  validateBillingPolicy,
  clampBillingPolicy,
};

export interface BillingSlaPolicy {
  sla_tiers: SlaTier[];
}

export const DEFAULT_SLA_TIERS: SlaTier[] = DEFAULT_BILLING_POLICY.sla_tiers;

export function validateSlaTiers(sla_tiers: any): { valid: boolean; errors: string[] } {
  const dummyPolicy = {
    ...DEFAULT_BILLING_POLICY,
    sla_tiers,
  };
  const res = validateBillingPolicy(dummyPolicy);
  const slaErrors = res.errors.filter((e) => e.includes('sla_tiers'));
  return {
    valid: slaErrors.length === 0,
    errors: slaErrors,
  };
}

export function clampBillingSlaPolicy(raw: any): BillingSlaPolicy {
  const clamped = clampBillingPolicy(raw);
  return {
    sla_tiers: clamped.sla_tiers,
  };
}

/**
 * Builds payload for updating admin SLA compensation policy without touching
 * customer renewal policy fields (renewal_lead_days, renewal_max_attempts, pre_notice_days).
 */
export function buildSlaPolicyMergePayload(sla_tiers: SlaTier[]): { sla_tiers: SlaTier[] } {
  return {
    sla_tiers: sla_tiers.map((t) => ({ hours: t.hours, days: t.days })),
  };
}

/**
 * Simulates Firestore set(payload, { merge: true }) operation.
 * Demonstrates that admin SLA policy updates preserve existing customer renewal policy fields.
 */
export function applySlaPolicyMerge(
  existingDoc: Record<string, any>,
  updates: { sla_tiers: SlaTier[] }
): Record<string, any> {
  const payload = buildSlaPolicyMergePayload(updates.sla_tiers);
  return {
    ...existingDoc,
    ...payload,
  };
}
