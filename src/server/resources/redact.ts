import type { ResourceDef } from './types';
import { getSensitiveColumnsForTable } from './registry';

export const SENSITIVE_KEY_REGEX =
  /^encrypted_|_encrypted$|_ciphertext$|_hash$|secret|password|token|private_key|api_key|cipher|hmac|ssn|resident_reg|rrn|account_no|account_number|card_no/i;

export function redactRow<T extends Record<string, any>>(
  def: ResourceDef,
  row: T
): T {
  if (!row || typeof row !== 'object' || Array.isArray(row)) {
    return row;
  }
  const hidden = new Set(def.hiddenColumns || []);
  if (def.table) {
    for (const col of getSensitiveColumnsForTable(def.table)) {
      hidden.add(col);
    }
  }
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(row)) {
    if (hidden.has(key)) {
      continue;
    }
    if (SENSITIVE_KEY_REGEX.test(key)) {
      continue;
    }
    result[key] = value;
  }
  return result as T;
}

export function toResponseRow<T extends Record<string, any>>(
  def: ResourceDef,
  row: T
): T {
  return redactRow(def, row);
}

export function toResponseRows<T extends Record<string, any>>(
  def: ResourceDef,
  rows: T[]
): T[] {
  if (!Array.isArray(rows)) {
    return rows;
  }
  return rows.map((r) => redactRow(def, r));
}
