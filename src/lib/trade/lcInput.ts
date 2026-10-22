import { createHash } from 'crypto';
import { TradeDocError } from './tradeDocModel';
import { parseYmd } from './ucpDates';
import { normalizePort } from './portAliases';

export interface LcPort { name: string; locode: string | null; }
export interface LcFields {
  issuing_bank: string; applicant: string; beneficiary: string; client_id: string | null;
  port_of_loading: LcPort; port_of_discharge: LcPort; latest_shipment_date: string;
  expiry_date: string; presentation_days: number; max_weight_kg: number | null;
  amount: string; currency: string; tolerance_pct: number;
  partial_shipment: 'ALLOWED' | 'PROHIBITED' | null; bank_holidays: string[]; memo: string;
}
export interface LcCreateInput extends LcFields { lc_number: string; }

const LC_NUMBER_REGEX = /^[A-Z0-9][A-Z0-9/._-]{0,34}$/;
const CONTROL_CHAR_REGEX = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F<>]/;
const AMOUNT_REGEX = /^(0|[1-9][0-9]{0,14})(\.[0-9]{1,2})?$/;
const CURRENCY_REGEX = /^[A-Za-z]{3}$/;
const CLIENT_ID_REGEX = /^[A-Za-z0-9_-]{1,128}$/;
const LC_FIELDS_KEYS = new Set([
  'issuing_bank', 'applicant', 'beneficiary', 'client_id', 'port_of_loading',
  'port_of_discharge', 'latest_shipment_date', 'expiry_date', 'presentation_days',
  'max_weight_kg', 'amount', 'currency', 'tolerance_pct', 'partial_shipment',
  'bank_holidays', 'memo',
]);

export function lcIdOf(companyCodeOrLcNumber: string, maybeLcNumber?: string): string {
  if (maybeLcNumber !== undefined) {
    const norm = maybeLcNumber.trim().toUpperCase();
    return createHash('sha256').update(`${companyCodeOrLcNumber}|${norm}`).digest('hex').slice(0, 32);
  }
  return encodeURIComponent(companyCodeOrLcNumber.trim().toUpperCase());
}

function invalidLc(field: string): never {
  throw new TradeDocError('INVALID_LC', null, { field });
}

function validateLcNumber(raw: unknown): string {
  if (typeof raw !== 'string') return invalidLc('lc_number');
  const upper = raw.trim().toUpperCase();
  if (!LC_NUMBER_REGEX.test(upper)) return invalidLc('lc_number');
  return upper;
}

function validateTextField(raw: unknown, field: string): string {
  if (typeof raw !== 'string') return invalidLc(field);
  const trimmed = raw.trim();
  if (trimmed.length < 1 || trimmed.length > 100 || CONTROL_CHAR_REGEX.test(trimmed)) return invalidLc(field);
  return trimmed;
}

function validatePort(raw: unknown, field: string): LcPort {
  const name = validateTextField(raw, field);
  const norm = normalizePort(name);
  if (norm.status === 'OK') return { name, locode: norm.code ?? null };
  if (norm.status === 'UNCERTAIN') return { name, locode: null };
  return invalidLc(field);
}

function validateDate(raw: unknown, field: string): string {
  if (typeof raw !== 'string' || !parseYmd(raw)) return invalidLc(field);
  return raw;
}

function validatePresentationDays(raw: unknown): number {
  if (raw === undefined) return 21;
  if (typeof raw !== 'number' || !Number.isInteger(raw) || raw < 1 || raw > 60) return invalidLc('presentation_days');
  return raw;
}

function validateMaxWeight(raw: unknown): number | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0 || raw > 1_000_000_000) return invalidLc('max_weight_kg');
  return raw;
}

function validateAmount(raw: unknown): string {
  const str = typeof raw === 'number' ? String(raw) : (typeof raw === 'string' ? raw : '');
  if (!AMOUNT_REGEX.test(str) || Number(str) <= 0) return invalidLc('amount');
  return str;
}

function validateCurrency(raw: unknown): string {
  if (typeof raw !== 'string' || !CURRENCY_REGEX.test(raw)) return invalidLc('currency');
  return raw.toUpperCase();
}

function validateTolerance(raw: unknown): number {
  if (raw === undefined) return 0;
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0 || raw > 10 || Math.round(raw * 100) / 100 !== raw) {
    return invalidLc('tolerance_pct');
  }
  return raw;
}

function validatePartialShipment(raw: unknown): 'ALLOWED' | 'PROHIBITED' | null {
  if (raw === undefined || raw === null) return null;
  if (raw === 'ALLOWED' || raw === 'PROHIBITED') return raw;
  return invalidLc('partial_shipment');
}

function validateBankHolidays(raw: unknown): string[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw) || raw.length > 60) return invalidLc('bank_holidays');
  for (const item of raw) {
    if (typeof item !== 'string' || !parseYmd(item)) return invalidLc('bank_holidays');
  }
  return Array.from(new Set(raw as string[])).sort();
}

function validateClientId(raw: unknown): string | null {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== 'string' || !CLIENT_ID_REGEX.test(raw)) return invalidLc('client_id');
  return raw;
}

function validateMemo(raw: unknown): string {
  if (raw === undefined) return '';
  if (typeof raw !== 'string' || raw.length > 500 || CONTROL_CHAR_REGEX.test(raw)) return invalidLc('memo');
  return raw;
}

export function assertLcDates(f: { latest_shipment_date: string; expiry_date: string }): void {
  if (f.latest_shipment_date > f.expiry_date) invalidLc('latest_shipment_date');
}

function validateFieldValue(k: string, v: unknown): unknown {
  if (k === 'issuing_bank' || k === 'applicant' || k === 'beneficiary') return validateTextField(v, k);
  if (k === 'port_of_loading' || k === 'port_of_discharge') return validatePort(v, k);
  if (k === 'latest_shipment_date' || k === 'expiry_date') return validateDate(v, k);
  if (k === 'presentation_days') return validatePresentationDays(v);
  if (k === 'max_weight_kg') return validateMaxWeight(v);
  if (k === 'amount') return validateAmount(v);
  if (k === 'currency') return validateCurrency(v);
  if (k === 'tolerance_pct') return validateTolerance(v);
  if (k === 'partial_shipment') return validatePartialShipment(v);
  if (k === 'bank_holidays') return validateBankHolidays(v);
  if (k === 'client_id') return validateClientId(v);
  if (k === 'memo') return validateMemo(v);
  throw new TradeDocError('INVALID_INPUT');
}

export function parseLcCreate(body: unknown): LcCreateInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TradeDocError('INVALID_INPUT');
  const obj = body as Record<string, unknown>;
  for (const k of Object.keys(obj)) {
    if (k !== 'branch_uid' && k !== 'branch_id' && k !== 'lc_number' && !LC_FIELDS_KEYS.has(k)) {
      throw new TradeDocError('INVALID_INPUT');
    }
  }
  const latest_shipment_date = validateDate(obj.latest_shipment_date, 'latest_shipment_date');
  const expiry_date = validateDate(obj.expiry_date, 'expiry_date');
  assertLcDates({ latest_shipment_date, expiry_date });
  return {
    lc_number: validateLcNumber(obj.lc_number), issuing_bank: validateTextField(obj.issuing_bank, 'issuing_bank'),
    applicant: validateTextField(obj.applicant, 'applicant'), beneficiary: validateTextField(obj.beneficiary, 'beneficiary'),
    port_of_loading: validatePort(obj.port_of_loading, 'port_of_loading'), port_of_discharge: validatePort(obj.port_of_discharge, 'port_of_discharge'),
    latest_shipment_date, expiry_date, amount: validateAmount(obj.amount), currency: validateCurrency(obj.currency),
    presentation_days: validatePresentationDays(obj.presentation_days), max_weight_kg: validateMaxWeight(obj.max_weight_kg),
    tolerance_pct: validateTolerance(obj.tolerance_pct), partial_shipment: validatePartialShipment(obj.partial_shipment),
    bank_holidays: validateBankHolidays(obj.bank_holidays), client_id: validateClientId(obj.client_id), memo: validateMemo(obj.memo),
  };
}

export function parseLcPatch(body: unknown): { rev: number; patch: Partial<LcFields> } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new TradeDocError('INVALID_INPUT');
  const obj = body as Record<string, unknown>;
  if ('lc_number' in obj) throw new TradeDocError('INVALID_INPUT');
  if (typeof obj.rev !== 'number' || !Number.isInteger(obj.rev) || obj.rev < 1) throw new TradeDocError('INVALID_INPUT');
  const patch: Partial<LcFields> = {};
  let count = 0;
  for (const k of Object.keys(obj)) {
    if (k === 'rev' || k === 'branch_uid' || k === 'branch_id') continue;
    if (!LC_FIELDS_KEYS.has(k)) throw new TradeDocError('INVALID_INPUT');
    count++;
    (patch as any)[k] = validateFieldValue(k, obj[k]);
  }
  if (count === 0) throw new TradeDocError('INVALID_INPUT');
  return { rev: obj.rev, patch };
}

export function lcRequestHash(input: LcCreateInput): string {
  return createHash('sha256').update(JSON.stringify({
    amount: input.amount, applicant: input.applicant, bank_holidays: input.bank_holidays,
    beneficiary: input.beneficiary, client_id: input.client_id, currency: input.currency,
    expiry_date: input.expiry_date, issuing_bank: input.issuing_bank,
    latest_shipment_date: input.latest_shipment_date, lc_number: input.lc_number,
    max_weight_kg: input.max_weight_kg, memo: input.memo, partial_shipment: input.partial_shipment,
    port_of_discharge: { locode: input.port_of_discharge.locode, name: input.port_of_discharge.name },
    port_of_loading: { locode: input.port_of_loading.locode, name: input.port_of_loading.name },
    presentation_days: input.presentation_days, tolerance_pct: input.tolerance_pct,
  })).digest('hex');
}
