import { TRADE_FIELD_SPECS } from '@/lib/trade/adapters/tradeFieldSpecs';
import { StoredField } from '@/services/trade/tradeFieldStore';

export type ReviewDocType = 'BL' | 'INVOICE' | 'PACKING';

export const TRADE_CORE_FIELDS: Record<ReviewDocType, readonly string[]> = {
  BL: [
    'bl_number',
    'container_numbers',
    'on_board_date',
    'port_of_loading',
    'port_of_discharge',
    'gross_weight_kg',
  ],
  INVOICE: ['invoice_number', 'total_amount', 'currency'],
  PACKING: ['gross_weight_kg'],
};

export const TRADE_NAME_FIELDS: Record<ReviewDocType, readonly string[]> = {
  BL: ['shipper', 'consignee', 'notify_party'],
  INVOICE: ['seller', 'buyer'],
  PACKING: [],
};

export function isBulkEligible(docType: ReviewDocType, name: string): boolean {
  const core = TRADE_CORE_FIELDS[docType];
  const names = TRADE_NAME_FIELDS[docType];
  return !core.includes(name) && !names.includes(name);
}

export function isEmptyValue(v: unknown): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === 'string') return v.trim() === '';
  if (Array.isArray(v)) return v.length === 0;
  return false;
}

export function humanEvidence(v: unknown): string {
  if (Array.isArray(v)) {
    return v.map((x) => String(x ?? '')).join(' ');
  }
  return String(v ?? '');
}

export interface Blocker {
  field: string;
  reason: 'REQUIRED' | 'UNCERTAIN' | 'FAILED_CHECK' | 'UNREVIEWED';
}

export function computeBlockers(
  docType: ReviewDocType,
  fields: Record<string, StoredField>
): Blocker[] {
  const specs = TRADE_FIELD_SPECS[docType] || [];
  const requiredNames = new Set(specs.filter((s) => s.required).map((s) => s.name));
  const candidateNames = new Set([...requiredNames, ...Object.keys(fields)]);

  const blockers: Blocker[] = [];

  for (const name of candidateNames) {
    const isRequired = requiredNames.has(name);
    const f = fields[name];

    if (!f) {
      if (isRequired) {
        blockers.push({ field: name, reason: 'REQUIRED' });
      }
      continue;
    }

    if (isRequired && isEmptyValue(f.value)) {
      blockers.push({ field: name, reason: 'REQUIRED' });
    } else if (f.status === 'FAILED_CHECK' && (!f.override_reason || f.override_reason.trim() === '')) {
      blockers.push({ field: name, reason: 'FAILED_CHECK' });
    } else if (f.status === 'UNCERTAIN') {
      blockers.push({ field: name, reason: 'UNCERTAIN' });
    } else if (typeof f.reviewed_at !== 'number') {
      blockers.push({ field: name, reason: 'UNREVIEWED' });
    }
  }

  return blockers.sort((a, b) => a.field.localeCompare(b.field));
}
