import { toKstDateString } from '@/lib/kst';

/**
 * Generate sequential-like unique Subcontract Order number
 * Format: SC-YYYYMMDD-XXXX
 */
export function generateSubcontractOrderNo(refId?: string): string {
  const dateStr = toKstDateString().replace(/-/g, '');
  const suffix = refId
    ? refId.slice(-4).toUpperCase()
    : Math.random().toString(36).substring(2, 6).toUpperCase();
  return `SC-${dateStr}-${suffix}`;
}
