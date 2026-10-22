import { toKstDateString } from '@/lib/kst';

export const MAX_LOT_ROWS = 200;
export interface LotRow { key: string; lotNumber: string; expiry: string; mfg: string; qty: string; }
export type LotRowsMode = 'NORMAL' | 'UNASSIGNED';
export interface ItemLotState { rows: LotRow[]; unassigned: boolean; }
export interface RowError { index: number; field: 'lotNumber' | 'expiry' | 'mfg' | 'qty'; code: string; }
export type LotsField = Array<{ lot_number?: string; qty: number; expiration_date?: string; mfg_date?: string; }>;
export type ValidateRowsResult =
  | { ok: true; lots: LotsField; notice?: 'FOOD_UNCONFIRMED' }
  | { ok: false; rowErrors: RowError[]; sumError?: 'LOT_QTY_MISMATCH' };

const LOT_NUMBER_REGEX = /^[A-Za-z0-9._-]{1,40}$/;

function isValidDateStr(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

export const newRow = (key: string): LotRow => ({ key, lotNumber: '', expiry: '', mfg: '', qty: '' });
export const canAddRow = (rows: LotRow[], mode: LotRowsMode): boolean => mode === 'NORMAL' && rows.length < MAX_LOT_ROWS;

export function sumQty(rows: LotRow[]): number {
  return rows.reduce((sum, r) => {
    const raw = (r.qty ?? '').trim();
    if (!/^\d+$/.test(raw)) return sum;
    const n = Number(raw);
    return sum + (Number.isSafeInteger(n) && n > 0 ? n : 0);
  }, 0);
}

export const buildLotsField = (res: ValidateRowsResult): LotsField | undefined =>
  res.ok && res.lots.length > 0 ? res.lots : undefined;

export function validateLotRows(
  rows: LotRow[],
  inboundQty: number,
  opts: { isFood: boolean; nowMs: number; mode: LotRowsMode }
): ValidateRowsResult {
  if (opts.mode === 'UNASSIGNED') {
    return { ok: true, lots: [], ...(opts.isFood ? { notice: 'FOOD_UNCONFIRMED' } : {}) };
  }
  const rowErrors: RowError[] = [], lots: LotsField = [], seenNumbers = new Set<string>();
  let totalQty = 0;
  const kstToday = toKstDateString(new Date(opts.nowMs));

  for (let i = 0; i < rows.length; i++) {
    const { lotNumber, expiry, mfg, qty } = rows[i];
    const rawNum = (lotNumber ?? '').trim(), qtyStr = (qty ?? '').trim();
    const exp = (expiry ?? '').trim(), mfgStr = (mfg ?? '').trim();

    const isValidQty = /^\d+$/.test(qtyStr) && Number.isSafeInteger(Number(qtyStr)) && Number(qtyStr) >= 1;
    if (!isValidQty) rowErrors.push({ index: i, field: 'qty', code: 'LOT_QTY_INVALID' });
    else totalQty += Number(qtyStr);

    if (rawNum) {
      if (!LOT_NUMBER_REGEX.test(rawNum)) rowErrors.push({ index: i, field: 'lotNumber', code: 'LOT_NUMBER_INVALID' });
      else if (seenNumbers.has(rawNum)) rowErrors.push({ index: i, field: 'lotNumber', code: 'LOT_NUMBER_DUP' });
      seenNumbers.add(rawNum);
    }
    if (opts.isFood && !exp) {
      rowErrors.push({ index: i, field: 'expiry', code: 'FOOD_EXPIRY_REQUIRED' });
    } else if (exp) {
      if (!isValidDateStr(exp)) rowErrors.push({ index: i, field: 'expiry', code: 'LOT_DATE_FORMAT_INVALID' });
      else if (exp < kstToday) rowErrors.push({ index: i, field: 'expiry', code: 'LOT_EXPIRED_ON_INBOUND' });
    }
    if (mfgStr) {
      if (!isValidDateStr(mfgStr)) rowErrors.push({ index: i, field: 'mfg', code: 'LOT_DATE_FORMAT_INVALID' });
      else if (exp && isValidDateStr(exp) && mfgStr > exp) rowErrors.push({ index: i, field: 'mfg', code: 'LOT_MFG_DATE_AFTER_EXPIRY' });
    }
    lots.push({
      qty: isValidQty ? Number(qtyStr) : 0,
      ...(rawNum ? { lot_number: rawNum } : {}),
      ...(exp ? { expiration_date: exp } : {}),
      ...(mfgStr ? { mfg_date: mfgStr } : {}),
    });
  }

  const sumError = totalQty !== inboundQty ? 'LOT_QTY_MISMATCH' as const : undefined;
  if (rowErrors.length > 0 || sumError) return { ok: false, rowErrors, ...(sumError ? { sumError } : {}) };
  return { ok: true, lots };
}

const LOT_ERROR_CODES = new Set([
  'FOOD_EXPIRY_REQUIRED', 'LOT_EXPIRED_ON_INBOUND', 'LOT_NUMBER_DUP',
  'LOT_NUMBER_INVALID', 'LOT_QTY_INVALID', 'LOT_QTY_MISMATCH',
  'LOT_MFG_DATE_AFTER_EXPIRY', 'LOT_DATE_FORMAT_INVALID', 'LOT_LINE_INVALID',
  'LOT_NOT_TRACKED', 'QMS_LOT_SINGLE', 'LOT_EXPIRY_MISMATCH',
  'LOT_COUNTER_MISMATCH', 'LOT_OPEN_LIMIT', 'LOT_FIELD_MISMATCH',
]);

export function mapLotErrorCode(code: string | undefined): string {
  return code && LOT_ERROR_CODES.has(code) ? `lotIn_err_${code.toLowerCase()}` : 'lotIn_err_unknown';
}
export const isLotErrorCode = (code: string | undefined): boolean => Boolean(code && LOT_ERROR_CODES.has(code));

export function getLotErrorText(c: string | undefined, t: (k: string) => string): string {
  if (c === 'FOOD_EXPIRY_REQUIRED') return t('lotIn_err_food_expiry_required');
  if (c === 'LOT_EXPIRED_ON_INBOUND') return t('lotIn_err_lot_expired_on_inbound');
  if (c === 'LOT_NUMBER_DUP') return t('lotIn_err_lot_number_dup');
  if (c === 'LOT_NUMBER_INVALID') return t('lotIn_err_lot_number_invalid');
  if (c === 'LOT_QTY_INVALID') return t('lotIn_err_lot_qty_invalid');
  if (c === 'LOT_QTY_MISMATCH') return t('lotIn_err_lot_qty_mismatch');
  if (c === 'LOT_MFG_DATE_AFTER_EXPIRY') return t('lotIn_err_lot_mfg_date_after_expiry');
  if (c === 'LOT_DATE_FORMAT_INVALID') return t('lotIn_err_lot_date_format_invalid');
  if (c === 'LOT_LINE_INVALID') return t('lotIn_err_lot_line_invalid');
  if (c === 'LOT_EXPIRY_MISMATCH') return t('lotIn_err_lot_expiry_mismatch');
  if (c === 'LOT_COUNTER_MISMATCH') return t('lotIn_err_lot_counter_mismatch');
  if (c === 'LOT_OPEN_LIMIT') return t('lotIn_err_lot_open_limit');
  if (c === 'LOT_NOT_TRACKED') return t('lotIn_err_lot_not_tracked');
  if (c === 'LOT_FIELD_MISMATCH') return t('lotIn_err_lot_field_mismatch');
  if (c === 'QMS_LOT_SINGLE') return t('lotIn_err_qms_lot_single');
  return t('lotIn_err_unknown');
}

export function lotFlagsFromDoc(data: unknown): { tracked: boolean | null; isFood: boolean } {
  if (!data || typeof data !== 'object') return { tracked: null, isFood: false };
  const d = data as Record<string, unknown>, isFood = d.is_food === true;
  const tracked = d.lot_tracked === true || (typeof d.lot_assigned_qty === 'number' && d.lot_assigned_qty > 0) || isFood || d.lot_counter_mismatch === true;
  return { tracked, isFood };
}

export async function resolveLotFlags(
  itemIds: string[],
  readDoc: (id: string) => Promise<unknown | null>
): Promise<Record<string, { tracked: boolean | null; isFood: boolean }>> {
  const result: Record<string, { tracked: boolean | null; isFood: boolean }> = {};
  await Promise.all(Array.from(new Set(itemIds)).map(async (id) => {
    try { result[id] = lotFlagsFromDoc(await readDoc(id)); }
    catch { result[id] = { tracked: null, isFood: false }; }
  }));
  return result;
}

export function lotsPayloadForItem<T extends { item_id: string }>(
  items: T[],
  state: Record<string, ValidateRowsResult | undefined>
): Array<T & { lots?: LotsField }> {
  return items.map((it) => {
    const s = state[it.item_id], lots = s && s.ok ? buildLotsField(s) : undefined;
    return lots ? { ...it, lots } : it;
  });
}

export function unassignedNotice(
  ids: string[],
  nameById: Record<string, string>
): { count: number; names: string[]; extra: number } | null {
  const unique = Array.from(new Set(ids));
  if (unique.length === 0) return null;
  const top3 = unique.slice(0, 3).map((id) => nameById[id] || id);
  return { count: unique.length, names: top3, extra: Math.max(0, unique.length - top3.length) };
}

export function formatUnassignedDoneNotice(
  ids: string[],
  nameById: Record<string, string>,
  t: (k: string) => string
): string | null {
  const n = unassignedNotice(ids, nameById);
  if (!n) return null;
  const tpl = n.extra > 0 ? t('lotIn_unassigned_done') : t('lotIn_unassigned_done_all');
  return tpl.replace(/{count}/g, String(n.count)).replace(/{names}/g, n.names.join(', ')).replace(/{extra}/g, String(n.extra));
}

export function validateInboundLots(
  items: Array<{ item_id: string; good_qty: number }>,
  flags: Record<string, { tracked: boolean | null; isFood: boolean }>,
  lotState: Record<string, ItemLotState | undefined>,
  nowMs: number
): { ok: boolean; results: Record<string, ValidateRowsResult> } {
  const results: Record<string, ValidateRowsResult> = {};
  let ok = true;
  for (const it of items) {
    if (flags[it.item_id]?.tracked === true && it.good_qty > 0) {
      const st = lotState[it.item_id] || { rows: [newRow(`init_${it.item_id}`)], unassigned: false };
      const res = validateLotRows(st.rows, it.good_qty, { isFood: Boolean(flags[it.item_id]?.isFood), nowMs, mode: st.unassigned ? 'UNASSIGNED' : 'NORMAL' });
      results[it.item_id] = res;
      if (!res.ok) ok = false;
    }
  }
  return { ok, results };
}
