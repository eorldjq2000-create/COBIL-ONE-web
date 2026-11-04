export const PRICE_NOTICE_DAYS = 30;
export const REFUND_WINDOW_DAYS = 7;

export interface SlaTier {
  hours: number;
  days: number;
}

export interface BillingPolicy {
  renewal_lead_days: number;
  renewal_max_attempts: number;
  pre_notice_days: number;
  sla_tiers: SlaTier[];
}

export const DEFAULT_BILLING_POLICY: BillingPolicy = {
  renewal_lead_days: 1,
  renewal_max_attempts: 3,
  pre_notice_days: 7,
  sla_tiers: [
    { hours: 3, days: 1 },
    { hours: 12, days: 3 },
    { hours: 24, days: 7 },
  ],
};

export function validateBillingPolicy(data: any): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!data || typeof data !== 'object') {
    return { valid: false, errors: ['Policy data must be an object.'] };
  }

  const { renewal_lead_days, renewal_max_attempts, pre_notice_days, sla_tiers } = data;

  if (
    typeof renewal_lead_days !== 'number' ||
    !Number.isInteger(renewal_lead_days) ||
    renewal_lead_days < 0 ||
    renewal_lead_days > 3
  ) {
    errors.push('renewal_lead_days must be an integer between 0 and 3.');
  }

  if (
    typeof renewal_max_attempts !== 'number' ||
    !Number.isInteger(renewal_max_attempts) ||
    renewal_max_attempts < 1 ||
    renewal_max_attempts > 5
  ) {
    errors.push('renewal_max_attempts must be an integer between 1 and 5.');
  }

  if (
    typeof pre_notice_days !== 'number' ||
    !Number.isInteger(pre_notice_days) ||
    pre_notice_days < 3 ||
    pre_notice_days > 14
  ) {
    errors.push('pre_notice_days must be an integer between 3 and 14.');
  }

  if (!Array.isArray(sla_tiers) || sla_tiers.length === 0) {
    errors.push('sla_tiers must be a non-empty array.');
  } else {
    let prevHours = 0;
    let prevDays = 0;

    for (let i = 0; i < sla_tiers.length; i++) {
      const tier = sla_tiers[i];
      if (!tier || typeof tier !== 'object') {
        errors.push(`sla_tiers[${i}] must be an object.`);
        continue;
      }

      const { hours, days } = tier;
      if (
        typeof hours !== 'number' ||
        !Number.isInteger(hours) ||
        hours < 1 ||
        hours > 72
      ) {
        errors.push(`sla_tiers[${i}].hours must be an integer between 1 and 72.`);
      }

      if (
        typeof days !== 'number' ||
        !Number.isInteger(days) ||
        days < 1 ||
        days > 30
      ) {
        errors.push(`sla_tiers[${i}].days must be an integer between 1 and 30.`);
      }

      if (hours <= prevHours) {
        errors.push(`sla_tiers[${i}].hours (${hours}) must be strictly greater than previous tier (${prevHours}).`);
      }
      if (days <= prevDays) {
        errors.push(`sla_tiers[${i}].days (${days}) must be strictly greater than previous tier (${prevDays}).`);
      }

      prevHours = hours;
      prevDays = days;
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

export function clampBillingPolicy(raw: any): BillingPolicy {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_BILLING_POLICY };
  }

  const { valid } = validateBillingPolicy(raw);
  if (valid) {
    return {
      renewal_lead_days: raw.renewal_lead_days,
      renewal_max_attempts: raw.renewal_max_attempts,
      pre_notice_days: raw.pre_notice_days,
      sla_tiers: raw.sla_tiers.map((t: any) => ({ hours: t.hours, days: t.days })),
    };
  }

  return {
    renewal_lead_days:
      Number.isInteger(raw.renewal_lead_days) && raw.renewal_lead_days >= 0 && raw.renewal_lead_days <= 3
        ? raw.renewal_lead_days
        : DEFAULT_BILLING_POLICY.renewal_lead_days,
    renewal_max_attempts:
      Number.isInteger(raw.renewal_max_attempts) && raw.renewal_max_attempts >= 1 && raw.renewal_max_attempts <= 5
        ? raw.renewal_max_attempts
        : DEFAULT_BILLING_POLICY.renewal_max_attempts,
    pre_notice_days:
      Number.isInteger(raw.pre_notice_days) && raw.pre_notice_days >= 3 && raw.pre_notice_days <= 14
        ? raw.pre_notice_days
        : DEFAULT_BILLING_POLICY.pre_notice_days,
    sla_tiers: Array.isArray(raw.sla_tiers) && raw.sla_tiers.length > 0 && validateBillingPolicy({ ...DEFAULT_BILLING_POLICY, sla_tiers: raw.sla_tiers }).errors.length === 0
      ? raw.sla_tiers.map((t: any) => ({ hours: t.hours, days: t.days }))
      : DEFAULT_BILLING_POLICY.sla_tiers,
  };
}
