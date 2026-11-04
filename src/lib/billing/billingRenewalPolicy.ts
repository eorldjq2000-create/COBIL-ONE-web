import { Firestore } from 'firebase-admin/firestore';
import {
  PRICE_NOTICE_DAYS,
  REFUND_WINDOW_DAYS,
  BILLING_POLICY_DEFAULTS,
  BillingPolicy,
  clampBillingPolicy,
  getBillingPolicy,
} from './billingPolicy';

export {
  PRICE_NOTICE_DAYS,
  REFUND_WINDOW_DAYS,
  BILLING_POLICY_DEFAULTS,
  clampBillingPolicy,
  getBillingPolicy,
};

export type BillingRenewalPolicy = BillingPolicy;
export { type BillingPolicy };

export const BILLING_RENEWAL_POLICY_DEFAULTS = BILLING_POLICY_DEFAULTS;

export const clampBillingRenewalPolicy = clampBillingPolicy;
export const getBillingRenewalPolicy = getBillingPolicy;

/**
 * Builds payload for updating customer renewal policy without touching
 * admin SLA fields (e.g. sla_tiers) when saved with { merge: true }.
 */
export function buildRenewalPolicyMergePayload(
  updates: Partial<BillingRenewalPolicy>
): Partial<BillingRenewalPolicy> {
  const result: Partial<BillingRenewalPolicy> = {};
  if (updates.renewal_lead_days !== undefined) {
    result.renewal_lead_days = updates.renewal_lead_days;
  }
  if (updates.renewal_max_attempts !== undefined) {
    result.renewal_max_attempts = updates.renewal_max_attempts;
  }
  if (updates.pre_notice_days !== undefined) {
    result.pre_notice_days = updates.pre_notice_days;
  }
  return result;
}

/**
 * Simulates Firestore set(payload, { merge: true }) operation.
 * Demonstrates that renewal policy updates preserve existing admin SLA policy fields.
 */
export function applyRenewalPolicyMerge(
  existingDoc: Record<string, any>,
  updates: Partial<BillingRenewalPolicy>
): Record<string, any> {
  const payload = buildRenewalPolicyMergePayload(updates);
  return {
    ...existingDoc,
    ...payload,
  };
}
