export const ALLOWED_KILL_SWITCH_KEYS = [
  'ml_demand_sensing',
  'dhl_tracking',
  'popbill_tax',
  'codef_finance',
  'document_ai_ocr',
  'public_api',
  'customer_webhook',
  'parcel_issue',
] as const;

export type KillSwitchKey = (typeof ALLOWED_KILL_SWITCH_KEYS)[number];

export function defaultSwitches(): Record<KillSwitchKey, boolean> {
  return {
    ml_demand_sensing: true,
    dhl_tracking: true,
    popbill_tax: true,
    codef_finance: true,
    document_ai_ocr: true,
    public_api: false,
    customer_webhook: false,
    parcel_issue: true,
  };
}
