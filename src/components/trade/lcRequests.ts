import type { LcBody, LcRow } from './lcForm.logic';
import { lcFieldLabel } from './lcForm.logic';
import { tradeErrorText } from './tradeDocList.logic';

const BASE = '/api/trade/letters-of-credit';
const JSON_HEADERS = { 'Content-Type': 'application/json' };

export function buildLcRowsRequest(): { url: string; init: { method: 'GET' } } {
  return { url: BASE, init: { method: 'GET' } };
}

export function buildLcCreateRequest(body: LcBody, idemKey: string): { url: string; init: RequestInit } {
  return {
    url: BASE,
    init: { method: 'POST', headers: { ...JSON_HEADERS, 'Idempotency-Key': idemKey }, body: JSON.stringify(body) },
  };
}

export function buildLcUpdateRequest(id: string, patch: Record<string, unknown>): { url: string; init: RequestInit } {
  return {
    url: `${BASE}/${encodeURIComponent(id)}`,
    init: { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) },
  };
}

export function buildLcDeleteRequest(id: string): { url: string; init: RequestInit } {
  return { url: `${BASE}/${encodeURIComponent(id)}`, init: { method: 'DELETE' } };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
const port = (v: unknown) => ({
  name: isObj(v) ? str(v.name) : '',
  locode: isObj(v) && typeof v.locode === 'string' ? v.locode : null,
});

export function parseLcRow(raw: unknown): LcRow | null {
  if (!isObj(raw) || typeof raw.id !== 'string' || typeof raw.lc_number !== 'string') return null;
  if (typeof raw.rev !== 'number' || typeof raw.archived_at === 'number') return null;
  const ps = raw.partial_shipment;
  return {
    id: raw.id, rev: raw.rev, lc_number: raw.lc_number,
    issuing_bank: str(raw.issuing_bank), applicant: str(raw.applicant), beneficiary: str(raw.beneficiary),
    port_of_loading: port(raw.port_of_loading), port_of_discharge: port(raw.port_of_discharge),
    latest_shipment_date: str(raw.latest_shipment_date), expiry_date: str(raw.expiry_date),
    presentation_days: num(raw.presentation_days, 21),
    max_weight_kg: typeof raw.max_weight_kg === 'number' ? raw.max_weight_kg : null,
    amount: typeof raw.amount === 'number' ? String(raw.amount) : str(raw.amount), currency: str(raw.currency),
    tolerance_pct: num(raw.tolerance_pct, 0),
    partial_shipment: ps === 'ALLOWED' || ps === 'PROHIBITED' ? ps : null,
    bank_holidays: Array.isArray(raw.bank_holidays) ? raw.bank_holidays.filter((d): d is string => typeof d === 'string') : [],
    memo: str(raw.memo),
  };
}

export function parseLcRows(json: unknown): { ok: true; rows: LcRow[] } | { ok: false } {
  if (!isObj(json) || !Array.isArray(json.lcs)) return { ok: false };
  const rows: LcRow[] = [];
  for (const item of json.lcs) {
    const row = parseLcRow(item);
    if (row) rows.push(row);
  }
  return { ok: true, rows };
}

export function parseLcSaved(json: unknown): LcRow | null {
  return isObj(json) ? parseLcRow(json.lc) : null;
}

export function parseLcDeleted(json: unknown): 'archived' | 'deleted' | null {
  if (!isObj(json)) return null;
  if (json.archived === true) return 'archived';
  if (json.deleted === true) return 'deleted';
  return null;
}

export type LcApiError = { code?: string; field?: string };

export function parseLcError(json: unknown): LcApiError {
  if (!isObj(json)) return {};
  return {
    code: typeof json.code === 'string' ? json.code : undefined,
    field: typeof json.field === 'string' ? json.field : undefined,
  };
}

export function lcErrorText(err: LcApiError, t: (k: string) => string): string {
  switch (err.code) {
    case 'INVALID_LC':
      return `${lcFieldLabel(err.field ?? '', t)}: ${t('입력값을 확인하세요')}`;
    case 'LC_EXISTS': return t('같은 번호의 신용장이 이미 있습니다');
    case 'REV_CONFLICT': return t('다른 사람이 먼저 고쳤습니다. 목록을 새로 불러온 뒤 다시 고치세요');
    case 'LC_NOT_FOUND': return t('신용장을 찾을 수 없습니다. 이미 지워졌을 수 있습니다');
    case 'INVALID_INPUT': case 'INVALID_JSON': return t('입력값을 확인하세요');
    default: return tradeErrorText(err.code, t);
  }
}

export function deletedText(result: 'archived' | 'deleted', t: (k: string) => string): string {
  return result === 'archived'
    ? t('이 신용장을 쓰는 서류가 있어 지우지 않고 보관했습니다')
    : t('신용장을 지웠습니다');
}

export function partialShipmentLabel(v: LcRow['partial_shipment'], t: (k: string) => string): string {
  if (v === 'ALLOWED') return t('허용');
  if (v === 'PROHIBITED') return t('금지');
  return t('정하지 않음');
}

export function amountText(row: Pick<LcRow, 'amount' | 'currency'>): string {
  const [int, dec] = row.amount.split('.');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `${dec ? `${grouped}.${dec}` : grouped} ${row.currency}`;
}

export function filterLcRows(rows: LcRow[], keyword: string): LcRow[] {
  const kw = keyword.trim().toLowerCase();
  if (!kw) return rows;
  return rows.filter(r => [r.lc_number, r.applicant, r.beneficiary, r.issuing_bank].some(v => v.toLowerCase().includes(kw)));
}
