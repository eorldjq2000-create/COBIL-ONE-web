import { TradeDocError } from '@/lib/trade/tradeDocModel';
import { ReviewDocType } from '@/lib/trade/tradeReviewRules';
import {
  allowedFieldNames,
  TRADE_FIELD_SPECS,
  LINE_SHAPES,
} from '@/lib/trade/adapters/tradeFieldSpecs';

export interface ParsedChange {
  field: string;
  kind: 'edit' | 'confirm' | 'override';
  value: unknown;
  override_reason: string | null;
}

export interface ParsedPatch {
  rev: number;
  changes: ParsedChange[];
  bulk: boolean;
}

const CONTROL_OR_TAG = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]|<|>/;

export function cleanText(raw: unknown, max: number, field: string): string {
  if (typeof raw !== 'string' || CONTROL_OR_TAG.test(raw)) {
    throw new TradeDocError('VALUE_INVALID', null, { field });
  }
  const trimmed = raw.trim();
  if (trimmed.length > max) {
    throw new TradeDocError('VALUE_INVALID', null, { field });
  }
  return trimmed;
}

export function parseFieldValue(
  docType: ReviewDocType,
  field: string,
  raw: unknown
): unknown {
  const specs = TRADE_FIELD_SPECS[docType] || [];
  const spec = specs.find((s) => s.name === field);
  if (!spec) {
    throw new TradeDocError('UNKNOWN_FIELD', null, { field });
  }

  if (spec.kind === 'string') {
    if (raw === null) return null;
    const text = cleanText(raw, 500, field);
    return text === '' ? null : text;
  }

  if (spec.kind === 'string[]') {
    if (raw === null) return null;
    if (!Array.isArray(raw) || raw.length > 50) {
      throw new TradeDocError('VALUE_INVALID', null, { field });
    }
    const result: string[] = [];
    for (const item of raw) {
      const text = cleanText(item, 500, field);
      if (text === '') throw new TradeDocError('VALUE_INVALID', null, { field });
      result.push(text);
    }
    return result;
  }

  if (spec.kind === 'lines') {
    if (!Array.isArray(raw) || raw.length > 100) {
      throw new TradeDocError('VALUE_INVALID', null, { field });
    }
    const shape = LINE_SHAPES[docType as 'INVOICE' | 'PACKING'];
    if (!shape) throw new TradeDocError('VALUE_INVALID', null, { field });
    const result: Record<string, string>[] = [];
    for (const row of raw) {
      if (!row || typeof row !== 'object' || Array.isArray(row)) {
        throw new TradeDocError('VALUE_INVALID', null, { field });
      }
      const keys = Object.keys(row);
      if (keys.length !== shape.length || shape.some((k) => !(k in row))) {
        throw new TradeDocError('VALUE_INVALID', null, { field });
      }
      const cleanedRow: Record<string, string> = {};
      for (const k of shape) {
        cleanedRow[k] = cleanText(row[k], 500, field);
      }
      result.push(cleanedRow);
    }
    return result;
  }

  throw new TradeDocError('VALUE_INVALID', null, { field });
}

export function parseFieldsPatch(
  body: unknown,
  docType: ReviewDocType
): ParsedPatch {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new TradeDocError('INVALID_INPUT');
  }

  const allowedTopKeys = ['rev', 'changes', 'confirm_ok_bulk'];
  if (Object.keys(body).some((k) => !allowedTopKeys.includes(k))) {
    throw new TradeDocError('INVALID_INPUT');
  }

  const rec = body as Record<string, unknown>;
  const rev = rec.rev;
  if (typeof rev !== 'number' || !Number.isInteger(rev) || rev < 1) {
    throw new TradeDocError('INVALID_INPUT');
  }

  if ('confirm_ok_bulk' in rec && typeof rec.confirm_ok_bulk !== 'boolean') {
    throw new TradeDocError('INVALID_INPUT');
  }
  const bulk = rec.confirm_ok_bulk === true;

  if ('changes' in rec && !Array.isArray(rec.changes)) {
    throw new TradeDocError('INVALID_INPUT');
  }
  const rawChanges = (rec.changes as unknown[]) ?? [];
  if (rawChanges.length > 60 || (rawChanges.length === 0 && !bulk)) {
    throw new TradeDocError('INVALID_INPUT');
  }

  const allowedFields = allowedFieldNames(docType);
  const seenFields = new Set<string>();
  const parsedChanges: ParsedChange[] = [];
  const allowedItemKeys = ['field', 'value', 'confirm', 'override_reason'];

  for (const item of rawChanges) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new TradeDocError('INVALID_INPUT');
    }
    const itemRec = item as Record<string, unknown>;
    if (Object.keys(itemRec).some((ik) => !allowedItemKeys.includes(ik))) {
      throw new TradeDocError('INVALID_INPUT');
    }

    const fieldName = itemRec.field;
    if (typeof fieldName !== 'string') throw new TradeDocError('INVALID_INPUT');

    if (!allowedFields.includes(fieldName)) {
      if (/^[a-z_]{1,40}$/.test(fieldName)) {
        throw new TradeDocError('UNKNOWN_FIELD', null, { field: fieldName });
      }
      throw new TradeDocError('INVALID_INPUT');
    }

    if (seenFields.has(fieldName)) throw new TradeDocError('INVALID_INPUT');
    seenFields.add(fieldName);

    const hasValue = 'value' in itemRec;
    const hasConfirm = 'confirm' in itemRec;
    const hasOverride = 'override_reason' in itemRec;
    const trueCount = (hasValue ? 1 : 0) + (hasConfirm ? 1 : 0) + (hasOverride ? 1 : 0);
    if (trueCount !== 1) throw new TradeDocError('INVALID_INPUT');

    if (hasConfirm) {
      if (itemRec.confirm !== true) throw new TradeDocError('INVALID_INPUT');
      parsedChanges.push({ field: fieldName, kind: 'confirm', value: null, override_reason: null });
    } else if (hasOverride) {
      if (typeof itemRec.override_reason !== 'string') throw new TradeDocError('INVALID_INPUT');
      const reason = cleanText(itemRec.override_reason, 200, fieldName);
      if (reason.length < 1) throw new TradeDocError('VALUE_INVALID', null, { field: fieldName });
      parsedChanges.push({ field: fieldName, kind: 'override', value: null, override_reason: reason });
    } else {
      const val = parseFieldValue(docType, fieldName, itemRec.value);
      parsedChanges.push({ field: fieldName, kind: 'edit', value: val, override_reason: null });
    }
  }

  return { rev, changes: parsedChanges, bulk };
}
