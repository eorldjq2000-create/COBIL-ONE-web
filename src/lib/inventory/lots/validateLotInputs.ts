import { toKstDateString } from '@/lib/kst';
import { isLotExpired } from './lotExpiry';
import { LotGuardError } from './lotGuard';

export interface LotInputLine {
  lot_number?: string | null;
  qty?: number;
  expiration_date?: string | null;
  mfg_date?: string | null;
  [key: string]: unknown;
}

export interface ValidatedLotLine {
  lot_number: string;
  qty: number;
  expiration_date?: string;
  mfg_date?: string;
  [key: string]: unknown;
}

export interface ValidateLotInputsOptions {
  isFood?: boolean;
  nowMs: number;
  generateLotNumber?: (index: number) => string;
  allowExpired?: boolean;
  skipQtyCheck?: boolean;
}

export interface ValidateLotInputsError {
  index?: number;
  code: string;
  message?: string;
}

export type ValidateLotInputsResult =
  | { ok: true; lines: ValidatedLotLine[] }
  | { ok: false; errors: ValidateLotInputsError[] };

const LOT_NUMBER_REGEX = /^[A-Za-z0-9._-]{1,40}$/;
function isValidDateStr(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function makeDefaultLotNumber(nowMs: number, idx: number): string {
  const dStr = toKstDateString(new Date(nowMs)).replace(/-/g, '');
  const hex = (1000 + (idx % 9000)).toString(36).toUpperCase().padStart(4, '0').slice(-4);
  return `L${dStr}-${hex}`;
}

export function validateLotInputs(
  lots: LotInputLine[] | undefined | null,
  itemQty: number,
  options: ValidateLotInputsOptions
): ValidateLotInputsResult {
  const errors: ValidateLotInputsError[] = [];
  const lines: ValidatedLotLine[] = [];
  const rawLots = Array.isArray(lots) ? lots : [];

  if (typeof itemQty !== 'number' || isNaN(itemQty) || itemQty < 0) {
    return { ok: false, errors: [{ code: 'ITEM_QTY_INVALID', message: 'Item qty invalid' }] };
  }

  const seenNumbers = new Set<string>();
  let sumQty = 0;

  for (let i = 0; i < rawLots.length; i++) {
    const raw = rawLots[i];
    if (!raw || typeof raw !== 'object') {
      errors.push({ index: i, code: 'LOT_LINE_INVALID', message: 'Invalid lot line' });
      continue;
    }

    const qty = raw.qty;
    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1) {
      errors.push({ index: i, code: 'LOT_QTY_INVALID', message: 'Each lot qty must be integer >= 1' });
    } else {
      sumQty += qty;
    }

    let lotNumber = '';
    const rawNum = raw.lot_number;
    if (rawNum === undefined || rawNum === null || rawNum === '') {
      lotNumber = options.generateLotNumber
        ? options.generateLotNumber(i)
        : makeDefaultLotNumber(options.nowMs, i);
    } else if (typeof rawNum === 'string') {
      const trimmed = rawNum.trim();
      if (!trimmed || !LOT_NUMBER_REGEX.test(trimmed)) {
        errors.push({ index: i, code: 'LOT_NUMBER_INVALID', message: 'Lot number must be 1-40 alphanumeric/._-' });
      } else {
        lotNumber = trimmed;
      }
    } else {
      errors.push({ index: i, code: 'LOT_NUMBER_INVALID', message: 'Lot number must be string' });
    }

    if (lotNumber) {
      if (seenNumbers.has(lotNumber)) {
        errors.push({ index: i, code: 'LOT_NUMBER_DUP', message: `Duplicate lot number: ${lotNumber}` });
      }
      seenNumbers.add(lotNumber);
    }

    const exp = typeof raw.expiration_date === 'string' ? raw.expiration_date.trim() : '';
    if (options.isFood && !exp) {
      errors.push({ index: i, code: 'FOOD_EXPIRY_REQUIRED', message: 'Food item requires expiration date' });
    } else if (exp) {
      if (!isValidDateStr(exp)) {
        errors.push({ index: i, code: 'LOT_DATE_FORMAT_INVALID', message: 'Expiration date must be YYYY-MM-DD' });
      } else if (!options.allowExpired && isLotExpired(exp, options.nowMs)) {
        errors.push({ index: i, code: 'LOT_EXPIRED_ON_INBOUND', message: 'Lot expired on inbound' });
      }
    }

    const mfg = typeof raw.mfg_date === 'string' ? raw.mfg_date.trim() : '';
    if (mfg) {
      if (!isValidDateStr(mfg)) {
        errors.push({ index: i, code: 'LOT_DATE_FORMAT_INVALID', message: 'Mfg date must be YYYY-MM-DD' });
      } else if (exp && isValidDateStr(exp) && mfg > exp) {
        errors.push({ index: i, code: 'LOT_MFG_DATE_AFTER_EXPIRY', message: 'Mfg date cannot be after expiration date' });
      }
    }

    lines.push({
      ...raw,
      lot_number: lotNumber,
      qty: typeof qty === 'number' && Number.isInteger(qty) && qty >= 1 ? qty : 0,
      expiration_date: exp || undefined,
      mfg_date: mfg || undefined,
    });
  }

  if (!options.skipQtyCheck && sumQty !== itemQty) {
    errors.push({ code: 'LOT_QTY_MISMATCH', message: `Sum of lots (${sumQty}) does not match item qty (${itemQty})` });
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }

  return { ok: true, lines };
}

export function validateLotInputsOrThrow(
  lots: LotInputLine[] | undefined | null,
  itemQty: number,
  options: ValidateLotInputsOptions
): ValidatedLotLine[] {
  const res = validateLotInputs(lots, itemQty, options);
  if (!res.ok) {
    const first = res.errors[0];
    throw new LotGuardError(first.code, 400, res.errors);
  }
  return res.lines;
}
