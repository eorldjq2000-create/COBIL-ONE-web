import { toKstDateTimeString } from '@/lib/kst';
import { toEpochMs } from '@/lib/subscription/trialRule';
import {
  EXPORT_SPECS,
  SENSITIVE_KEY_REGEX,
  type ExportColumn,
  type ExportEntity,
} from '@/lib/export/entityExport';

export const PUBLIC_API_ENTITIES = [
  'items',
  'clients',
  'sales-orders',
  'purchase-orders',
  'journal-entries',
] as const;

export type PublicApiEntity = (typeof PUBLIC_API_ENTITIES)[number];

export const PUBLIC_API_SCOPES = [
  'read:items',
  'read:clients',
  'read:sales-orders',
  'read:purchase-orders',
  'read:journal-entries',
] as const;

export type PublicApiScope = (typeof PUBLIC_API_SCOPES)[number];

const SALES_ORDER_ITEM_KEYS = [
  'item_id',
  'sku_code',
  'item_name',
  'quantity',
  'price',
  'supply_amount',
  'vat',
  'total_price',
  'shipped_qty',
  'remaining_qty',
] as const;

const JOURNAL_ENTRY_LINE_KEYS = [
  'account_code',
  'account_name',
  'debit',
  'credit',
  'memo',
] as const;

export function toKstIso(v: unknown): string | null {
  const ms = toEpochMs(v);
  if (ms === null || !Number.isFinite(ms)) {
    return null;
  }
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) {
    return null;
  }
  const kstFormatted = toKstDateTimeString(d);
  return `${kstFormatted.replace(' ', 'T')}+09:00`;
}

function extractApiValue(col: ExportColumn, data: Record<string, unknown>): unknown {
  if (col.key.startsWith('_') || SENSITIVE_KEY_REGEX.test(col.key)) {
    return null;
  }

  let val: unknown = data[col.key];
  if ((val === undefined || val === null || val === '') && col.fallbackKeys) {
    for (const fb of col.fallbackKeys) {
      if (!fb.startsWith('_') && !SENSITIVE_KEY_REGEX.test(fb)) {
        const candidate = data[fb];
        if (candidate !== undefined && candidate !== null && candidate !== '') {
          val = candidate;
          break;
        }
      }
    }
  }

  if (val === undefined || val === null) {
    return null;
  }

  if (col.isDate) {
    return toKstIso(val);
  }

  if (val instanceof Date || (typeof val === 'object' && ('toDate' in (val as object) || 'seconds' in (val as object) || '_seconds' in (val as object)))) {
    return toKstIso(val);
  }

  if (typeof val === 'number') {
    return Number.isFinite(val) ? val : null;
  }

  if (typeof val === 'boolean') {
    return val;
  }

  if (typeof val === 'string') {
    return val;
  }

  return null;
}

function cleanArrayItems<K extends string>(
  raw: unknown,
  allowedKeys: readonly K[]
): Array<Record<K, unknown>> {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.map((item) => {
    const cleaned = {} as Record<K, unknown>;
    if (!item || typeof item !== 'object') {
      for (const k of allowedKeys) {
        cleaned[k] = null;
      }
      return cleaned;
    }
    const itemObj = item as Record<string, unknown>;
    for (const k of allowedKeys) {
      const val = itemObj[k];
      if (val === undefined || val === null) {
        cleaned[k] = null;
      } else if (typeof val === 'number') {
        cleaned[k] = Number.isFinite(val) ? val : null;
      } else if (typeof val === 'boolean' || typeof val === 'string') {
        cleaned[k] = val;
      } else {
        cleaned[k] = null;
      }
    }
    return cleaned;
  });
}

export function toApiObject(
  entity: PublicApiEntity,
  id: string,
  data: Record<string, unknown>,
  listId?: string
): Record<string, unknown> | null {
  if (!PUBLIC_API_ENTITIES.includes(entity)) {
    throw new Error(`Unknown entity: ${entity}`);
  }

  if (!data || typeof data !== 'object' || data.is_deleted === true) {
    return null;
  }

  const spec = EXPORT_SPECS[entity as ExportEntity];
  const out: Record<string, unknown> = {};

  if (entity === 'items') {
    const effectiveListId = listId || (typeof data.list_id === 'string' ? data.list_id : (id.includes('~') ? id.split('~')[0] : ''));
    const effectiveItemId = id.includes('~') ? id.split('~')[1] : id;
    const effectiveId = effectiveListId ? `${effectiveListId}~${effectiveItemId}` : effectiveItemId;

    out.id = effectiveId;
    for (const col of spec.columns) {
      out[col.key] = extractApiValue(col, data);
    }
    out.list_id = effectiveListId || null;
    out.item_id = effectiveItemId;
    return out;
  }

  out.id = id;
  for (const col of spec.columns) {
    out[col.key] = extractApiValue(col, data);
  }

  if (entity === 'sales-orders') {
    out.client_id = typeof data.client_id === 'string' ? data.client_id : (data.client_id ?? null);
    const cleaned = cleanArrayItems(data.items, SALES_ORDER_ITEM_KEYS);
    if (cleaned.length > 200) {
      out.items = cleaned.slice(0, 200);
      out.items_truncated = true;
    } else {
      out.items = cleaned;
    }
  } else if (entity === 'journal-entries') {
    const cleaned = cleanArrayItems(data.lines, JOURNAL_ENTRY_LINE_KEYS);
    if (cleaned.length > 200) {
      out.lines = cleaned.slice(0, 200);
      out.lines_truncated = true;
    } else {
      out.lines = cleaned;
    }
  }

  return out;
}
