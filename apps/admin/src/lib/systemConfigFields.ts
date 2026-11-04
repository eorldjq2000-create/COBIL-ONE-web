import { PARCEL_PUBLIC_FIELDS } from '@/lib/parcelConfigPolicy';

export const NON_SECRET = new Set([
  'weather_enabled', 'tax_invoice_enabled', 'bank_enabled',
  'card_enabled', 'ocr_enabled', 'tracking_enabled', 'active_ocr_provider',
  'codef_env', 'codef_card_daily_sync_limit',
  'public_api_max_keys', 'public_api_daily_requests', 'public_api_daily_reads',
  'public_api_per_minute', 'public_api_max_key_days', 'webhook_max_endpoints',
  'edi_relay_enabled',
  ...PARCEL_PUBLIC_FIELDS,
]);

export function maskConfigData(data: Record<string, any>): Record<string, any> {
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(data)) {
    if (NON_SECRET.has(key)) {
      result[key] = value;
    } else if (Array.isArray(value)) {
      result[key] = { __masked: true, hasValue: value.length > 0, count: value.length };
    } else {
      const hasValue = typeof value === 'string' ? value.trim().length > 0 : Boolean(value);
      result[key] = { __masked: true, hasValue };
    }
  }
  return result;
}
