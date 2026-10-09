/**
 * Trade Fields Validator
 * Pure functions: Combines ISO 6346, dates, ports, amounts, evidence check, and field trust.
 */

import { validateContainerNo } from './iso6346';
import { normalizeTradeDate, validateDateSequence } from './tradeDates';
import { normalizePort } from './portAliases';
import { parseWeightKg, validateInvoiceAmount } from './tradeAmounts';

export type DocType = 'BL' | 'INVOICE' | 'PACKING';
export type FieldStatus = 'OK' | 'UNCERTAIN' | 'FAILED_CHECK';

export interface TradeFieldInput {
  value: unknown;
  evidence_text?: string;
  page?: number;
}

export interface ValidatedFieldResult {
  status: FieldStatus;
  value: unknown;
  normalized?: unknown;
  reason?: string;
}

export interface FieldTrustTable {
  fields?: Record<string, Record<string, number>>;
}

export type FieldTrustInput = Record<string, number> | FieldTrustTable;

export interface ValidateTradeFieldsOptions {
  today: string;
  trust: FieldTrustInput;
}

const REQUIRED_FIELDS: Record<DocType, string[]> = {
  BL: ['bl_number', 'shipper', 'consignee', 'vessel', 'port_of_loading', 'port_of_discharge', 'on_board_date', 'container_numbers', 'packages_total', 'gross_weight_kg'],
  INVOICE: ['invoice_number', 'invoice_date', 'seller', 'buyer', 'currency', 'total_amount'],
  PACKING: ['packages_total', 'gross_weight_kg'],
};

export function checkEvidence(val: unknown, evidence?: string): { ok: boolean; reason?: string } {
  if (!evidence || !evidence.trim()) return { ok: false, reason: 'MISSING_EVIDENCE' };
  if (val === null || val === undefined) return { ok: false, reason: 'EMPTY_VALUE' };

  const valArr = Array.isArray(val) ? val : [val];
  if (valArr.length === 0) return { ok: false, reason: 'EMPTY_VALUE' };

  const normEvidence = String(evidence).trim();
  for (const item of valArr) {
    const str = String(item ?? '').trim();
    if (!str) return { ok: false, reason: 'EMPTY_VALUE' };

    if (/^-?[\d,]*\.?\d+$/.test(str)) {
      const valNum = Number(str.replace(/,/g, ''));
      const tokens = normEvidence.match(/-?\d[\d,]*(?:\.\d+)?/g);
      const matched = tokens?.some(t => Number(t.replace(/,/g, '')) === valNum);
      if (!matched) return { ok: false, reason: 'VALUE_NOT_IN_EVIDENCE' };
      continue;
    }

    const chars = Array.from(str).map(c => c.replace(/[/\\^$*+?.()|[\]{}]/g, '\\$&'));
    const patternStr = chars.map((c, i) => (i === 0 ? c : `\\s*${c}`)).join('');
    const prefix = /[a-zA-Z0-9가-힣]/.test(chars[0]) ? '(?<![a-zA-Z0-9가-힣])' : '';
    const suffix = /[a-zA-Z0-9가-힣]/.test(chars[chars.length - 1]) ? '(?![a-zA-Z0-9가-힣])' : '';

    const regex = new RegExp(`${prefix}${patternStr}${suffix}`, 'iu');
    if (!regex.test(normEvidence)) return { ok: false, reason: 'VALUE_NOT_IN_EVIDENCE' };
  }
  return { ok: true };
}

function getTrustAccuracy(name: string, docType: DocType, trust: FieldTrustInput): number {
  if (!trust) return 0;
  let val: unknown;
  if ('fields' in trust && trust.fields) {
    const docFields = (trust.fields as Record<string, Record<string, unknown>>)[docType];
    val = docFields ? docFields[name] : undefined;
  } else {
    val = (trust as Record<string, unknown>)[name];
  }
  return typeof val === 'number' && !isNaN(val) ? val : 0;
}

export function validateTradeFields(
  docType: DocType,
  fields: Record<string, TradeFieldInput>,
  options: ValidateTradeFieldsOptions
): Record<string, ValidatedFieldResult> {
  const results: Record<string, ValidatedFieldResult> = {};
  const isRequired = (k: string) => REQUIRED_FIELDS[docType]?.includes(k);

  for (const [name, input] of Object.entries(fields)) {
    const val = input.value;
    let status: FieldStatus = 'OK';
    let normalized: unknown = val;
    let reason: string | undefined;

    const isEmpty = val === null || val === undefined || (typeof val === 'string' && val.trim() === '');
    if (isEmpty) {
      status = isRequired(name) ? 'FAILED_CHECK' : 'UNCERTAIN';
      reason = isRequired(name) ? 'MISSING' : 'EMPTY_VALUE';
    } else {
      const ev = checkEvidence(val, input.evidence_text);
      if (!ev.ok) {
        status = 'UNCERTAIN';
        reason = ev.reason;
      }

      if (name === 'container_numbers') {
        const arr = Array.isArray(val) ? val : [val];
        const normArr = arr.map(item => validateContainerNo(item).normalized).filter(Boolean) as string[];
        if (arr.length === 0 || normArr.length !== arr.length) {
          status = 'FAILED_CHECK';
          reason = 'INVALID_CONTAINER_CHECK_DIGIT';
        } else {
          normalized = normArr;
        }
      } else if (name.endsWith('_date') || name === 'on_board_date') {
        const dRes = normalizeTradeDate(val, { today: options.today });
        if (dRes.status === 'FAILED_CHECK') {
          status = 'FAILED_CHECK';
          reason = dRes.reason;
        } else if (dRes.status === 'UNCERTAIN') {
          if (status === 'OK') status = 'UNCERTAIN';
          reason = dRes.reason;
        }
        if (dRes.value) normalized = dRes.value;
      } else if (name.startsWith('port_of_')) {
        const pRes = normalizePort(val);
        if (pRes.status === 'FAILED_CHECK') {
          status = 'FAILED_CHECK';
          reason = pRes.reason;
        } else if (pRes.status === 'UNCERTAIN') {
          if (status === 'OK') status = 'UNCERTAIN';
          reason = pRes.reason;
        }
        if (pRes.code) normalized = pRes.code;
      } else if (name.endsWith('_weight_kg') || name === 'gross_weight_kg') {
        const wRes = parseWeightKg(val);
        if (wRes.status === 'FAILED_CHECK') {
          status = 'FAILED_CHECK';
          reason = wRes.error;
        } else if (wRes.status === 'UNCERTAIN') {
          if (status === 'OK') status = 'UNCERTAIN';
          reason = wRes.error;
        } else {
          normalized = wRes.kg;
        }
      }
    }

    results[name] = { status, value: val, normalized, reason };
  }

  // Cross-field date check (BL: issue_date >= on_board_date)
  if (fields.issue_date?.value && fields.on_board_date?.value) {
    const validSeq = validateDateSequence(String(fields.issue_date.value), String(fields.on_board_date.value), { today: options.today });
    if (!validSeq && results.issue_date) {
      results.issue_date.status = 'FAILED_CHECK';
      results.issue_date.reason = 'ISSUE_DATE_BEFORE_ON_BOARD_DATE';
    }
  }

  // Cross-field invoice amounts check
  if (docType === 'INVOICE' && fields.currency && fields.total_amount) {
    const linesInput = Array.isArray(fields.lines?.value) ? fields.lines.value : undefined;
    const invRes = validateInvoiceAmount(fields.currency.value, fields.total_amount.value, linesInput);
    if (!invRes.ok) {
      if (results.total_amount) {
        results.total_amount.status = invRes.status;
        results.total_amount.reason = invRes.error;
      }
      if (results.currency && invRes.error === 'INVALID_CURRENCY') {
        results.currency.status = 'FAILED_CHECK';
        results.currency.reason = invRes.error;
      }
    } else {
      if (results.currency && invRes.normalizedCurrency) results.currency.normalized = invRes.normalizedCurrency;
      if (results.total_amount && invRes.normalizedTotal !== undefined) results.total_amount.normalized = invRes.normalizedTotal;
    }
  }

  for (const req of REQUIRED_FIELDS[docType] ?? []) {
    if (!results[req]) results[req] = { status: 'FAILED_CHECK', value: null, reason: 'MISSING' };
  }

  for (const [name, res] of Object.entries(results)) {
    if (res.status === 'OK' && getTrustAccuracy(name, docType, options.trust) < 0.95) {
      res.status = 'UNCERTAIN';
      res.reason = 'LOW_FIELD_TRUST';
    }
  }

  return results;
}
