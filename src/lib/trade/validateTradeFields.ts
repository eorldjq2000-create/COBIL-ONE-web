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
  today?: string | { getFullYear(): number; getMonth(): number; getDate(): number };
  trust?: FieldTrustInput;
}

const REQUIRED_FIELDS: Record<DocType, string[]> = {
  BL: [
    'bl_number', 'shipper', 'consignee', 'vessel',
    'port_of_loading', 'port_of_discharge', 'on_board_date',
    'container_numbers', 'packages_total', 'gross_weight_kg'
  ],
  INVOICE: ['invoice_number', 'invoice_date', 'seller', 'buyer', 'currency', 'total_amount'],
  PACKING: ['packages_total', 'gross_weight_kg'],
};

function normalizeForEvidence(val: unknown): string {
  return String(val ?? '').toLowerCase().replace(/[\s\-_,.:;/\\]/g, '');
}

function checkEvidence(val: unknown, evidence?: string): { ok: boolean; reason?: string } {
  if (!evidence || !evidence.trim()) return { ok: false, reason: 'MISSING_EVIDENCE' };
  const needle = normalizeForEvidence(val);
  const haystack = normalizeForEvidence(evidence);
  if (!haystack.includes(needle)) return { ok: false, reason: 'VALUE_NOT_IN_EVIDENCE' };
  return { ok: true };
}

function getTrustAccuracy(name: string, docType: DocType, trust?: FieldTrustInput): number | undefined {
  if (!trust) return undefined;
  if ('fields' in trust && trust.fields) {
    const docFields = (trust.fields as Record<string, Record<string, number>>)[docType];
    return docFields ? docFields[name] : undefined;
  }
  return (trust as Record<string, number>)[name];
}

export function validateTradeFields(
  docType: DocType,
  fields: Record<string, TradeFieldInput>,
  options: ValidateTradeFieldsOptions = {}
): Record<string, ValidatedFieldResult> {
  const results: Record<string, ValidatedFieldResult> = {};

  // 1. Process all provided fields
  for (const [name, input] of Object.entries(fields)) {
    const val = input.value;
    let status: FieldStatus = 'OK';
    let normalized: unknown = val;
    let reason: string | undefined;

    const ev = checkEvidence(val, input.evidence_text);
    if (!ev.ok) {
      status = 'UNCERTAIN';
      reason = ev.reason;
    }

    if (name === 'container_numbers') {
      const arr = Array.isArray(val) ? val : [val];
      const normArr: string[] = [];
      let containerFailed = false;
      for (const item of arr) {
        const cRes = validateContainerNo(item);
        if (!cRes.ok || !cRes.normalized) {
          containerFailed = true;
          break;
        }
        normArr.push(cRes.normalized);
      }
      if (containerFailed || arr.length === 0) {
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
      if (!wRes.ok) {
        status = 'FAILED_CHECK';
        reason = wRes.error;
      } else {
        normalized = wRes.kg;
      }
    }

    results[name] = { status, value: val, normalized, reason };
  }

  // Cross-field date check (BL: issue_date <= on_board_date)
  if (fields.issue_date?.value && fields.on_board_date?.value) {
    const validSeq = validateDateSequence(String(fields.issue_date.value), String(fields.on_board_date.value));
    if (!validSeq && results.issue_date) {
      results.issue_date.status = 'FAILED_CHECK';
      results.issue_date.reason = 'ISSUE_DATE_AFTER_ON_BOARD_DATE';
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

  // Check required fields
  for (const req of REQUIRED_FIELDS[docType] ?? []) {
    if (!results[req] || results[req].value === null || results[req].value === undefined || results[req].value === '') {
      results[req] = { status: 'FAILED_CHECK', value: results[req]?.value ?? null, reason: 'REQUIRED_FIELD_MISSING' };
    }
  }

  // Apply Field Trust: If status is OK but accuracy < 0.95, downgrade to UNCERTAIN
  for (const [name, res] of Object.entries(results)) {
    if (res.status === 'OK') {
      const acc = getTrustAccuracy(name, docType, options.trust);
      if (acc !== undefined && acc < 0.95) {
        res.status = 'UNCERTAIN';
        res.reason = 'LOW_FIELD_TRUST';
      }
    }
  }

  return results;
}
