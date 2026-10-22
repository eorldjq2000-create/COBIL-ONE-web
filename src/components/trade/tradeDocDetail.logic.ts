import { TradeAccessView, tradeErrorText } from './tradeDocList.logic';

export interface FieldView {
  value: unknown; evidence_text: string; page: number | null;
  status: 'OK' | 'UNCERTAIN' | 'FAILED_CHECK'; reason: string | null; normalized: unknown;
  source: 'gemini' | 'upstage' | 'gemini+upstage' | 'human'; candidates: string[];
  override_reason: string | null; reviewed_by: string | null; reviewed_at: number | null;
  reviewed_via: 'single' | 'bulk' | 'edit' | null;
}
export interface DocView {
  id: string; doc_type: 'BL' | 'INVOICE' | 'PACKING' | 'AUTO'; status: string;
  error?: { code: string } | null; page_count?: number | null;
  files: Array<{ n: number; mime: string; size_bytes: number; pages?: number | null }>;
  engine?: { model_version?: string; retried_fields?: string[]; retry_provider?: string } | null;
  fields: Record<string, FieldView>; history?: unknown[]; shipment_id?: string | null;
  confirmed_by?: string | null; confirmed_at?: number | null; void_reason?: string | null;
  branch_uid?: string | null; created_at: number; created_by?: string | null;
  updated_at?: number | null; rev: number; lc_id?: string | null; lc_check?: unknown;
}
export interface Blocker { field: string; reason: 'REQUIRED' | 'UNCERTAIN' | 'FAILED_CHECK' | 'UNREVIEWED'; }

// 출처: tradeFieldSpecs.ts:12~49
export const FIELD_ORDER: Record<'BL' | 'INVOICE' | 'PACKING', Array<{ name: string; kind: 'string' | 'string[]' | 'lines'; required: boolean }>> = {
  BL: [
    { name: 'bl_number', kind: 'string', required: true }, { name: 'shipper', kind: 'string', required: true }, { name: 'consignee', kind: 'string', required: true }, { name: 'notify_party', kind: 'string', required: false }, { name: 'vessel', kind: 'string', required: true },
    { name: 'voyage', kind: 'string', required: false }, { name: 'port_of_loading', kind: 'string', required: true }, { name: 'port_of_discharge', kind: 'string', required: true }, { name: 'on_board_date', kind: 'string', required: true }, { name: 'issue_date', kind: 'string', required: false },
    { name: 'container_numbers', kind: 'string[]', required: true }, { name: 'packages_total', kind: 'string', required: true }, { name: 'package_unit', kind: 'string', required: false }, { name: 'gross_weight_kg', kind: 'string', required: true }, { name: 'measurement_cbm', kind: 'string', required: false },
  ],
  INVOICE: [
    { name: 'invoice_number', kind: 'string', required: true }, { name: 'invoice_date', kind: 'string', required: true }, { name: 'seller', kind: 'string', required: true }, { name: 'buyer', kind: 'string', required: true },
    { name: 'lc_number', kind: 'string', required: false }, { name: 'currency', kind: 'string', required: true }, { name: 'total_amount', kind: 'string', required: true }, { name: 'lines', kind: 'lines', required: false },
  ],
  PACKING: [
    { name: 'packing_number', kind: 'string', required: false }, { name: 'packages_total', kind: 'string', required: true }, { name: 'gross_weight_kg', kind: 'string', required: true }, { name: 'net_weight_kg', kind: 'string', required: false }, { name: 'lines', kind: 'lines', required: false },
  ],
};
// 출처: tradeReviewRules.ts:6~21
export const CORE_FIELDS = {
  BL: ['bl_number', 'container_numbers', 'on_board_date', 'port_of_loading', 'port_of_discharge', 'gross_weight_kg'],
  INVOICE: ['invoice_number', 'total_amount', 'currency'], PACKING: ['gross_weight_kg'],
} as const;
export const NAME_FIELDS = {
  BL: ['shipper', 'consignee', 'notify_party'], INVOICE: ['seller', 'buyer'], PACKING: [],
} as const;

const CONTROL_OR_TAG = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]|<|>/;

export function parseDocResponse(json: unknown): { ok: true; doc: DocView } | { ok: false } {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return { ok: false };
  const d = json as Record<string, unknown>;
  if (typeof d.id !== 'string' || !['BL', 'INVOICE', 'PACKING', 'AUTO'].includes(d.doc_type as string) ||
      typeof d.status !== 'string' || typeof d.rev !== 'number' || !Number.isInteger(d.rev) || d.rev < 1 ||
      !Array.isArray(d.files) || typeof d.created_at !== 'number' || !d.fields || typeof d.fields !== 'object' || Array.isArray(d.fields)) return { ok: false };
  if (d.files.some((f) => !f || typeof f !== 'object' || !Number.isInteger(f.n) || typeof f.mime !== 'string' || typeof f.size_bytes !== 'number')) return { ok: false };
  const parsedFields: Record<string, FieldView> = {};
  for (const [k, v] of Object.entries(d.fields as Record<string, unknown>)) {
    if (!v || typeof v !== 'object' || Array.isArray(v)) return { ok: false };
    const fv = v as Record<string, unknown>;
    if (!['OK', 'UNCERTAIN', 'FAILED_CHECK'].includes(fv.status as string) ||
        typeof fv.evidence_text !== 'string' || (fv.page !== null && typeof fv.page !== 'number') ||
        !Array.isArray(fv.candidates) || fv.candidates.some((c) => typeof c !== 'string') ||
        (fv.override_reason !== null && typeof fv.override_reason !== 'string') ||
        (fv.reviewed_at !== null && typeof fv.reviewed_at !== 'number') || typeof fv.source !== 'string') return { ok: false };
    parsedFields[k] = fv as unknown as FieldView;
  }
  return { ok: true, doc: { ...(d as unknown as DocView), fields: parsedFields, lc_id: typeof d.lc_id === 'string' ? d.lc_id : null, lc_check: d.lc_check ?? null } };
}

export function fieldLabel(name: string, t: (k: string) => string): string {
  switch (name) {
    case 'bl_number': return t('B/L 번호'); case 'shipper': return t('송하인'); case 'consignee': return t('수하인'); case 'notify_party': return t('통지처');
    case 'vessel': return t('선박명'); case 'voyage': return t('항차'); case 'port_of_loading': return t('선적항'); case 'port_of_discharge': return t('양륙항');
    case 'on_board_date': return t('선적일'); case 'issue_date': return t('발행일'); case 'container_numbers': return t('컨테이너 번호'); case 'packages_total': return t('총 포장 수');
    case 'package_unit': return t('포장 단위'); case 'gross_weight_kg': return t('총중량(kg)'); case 'measurement_cbm': return t('용적(CBM)'); case 'invoice_number': return t('송장 번호');
    case 'invoice_date': return t('송장일'); case 'seller': return t('판매자'); case 'buyer': return t('구매자'); case 'lc_number': return t('신용장 번호');
    case 'currency': return t('통화'); case 'total_amount': return t('총 금액'); case 'lines': return t('품목'); case 'packing_number': return t('포장명세서 번호');
    case 'net_weight_kg': return t('순중량(kg)'); default: return t('알 수 없는 칸');
  }
}
export function fieldStateLabel(f: FieldView | null, t: (k: string) => string): string {
  if (!f) return t('빈 칸');
  if (f.status === 'FAILED_CHECK') return t('검증 실패');
  if (f.status === 'UNCERTAIN') return t('확인 필요');
  return f.reviewed_at === null ? t('아직 안 봄') : t('확인함');
}
export function orderedFields(doc: DocView): Array<{ name: string; field: FieldView | null; group: 'ATTENTION' | 'OK' }> {
  if (doc.doc_type === 'AUTO') return [];
  const specs = FIELD_ORDER[doc.doc_type] || [];
  const att: Array<{ name: string; field: FieldView | null; group: 'ATTENTION' | 'OK'; rank: number }> = [];
  const okList: Array<{ name: string; field: FieldView | null; group: 'ATTENTION' | 'OK' }> = [];
  for (const s of specs) {
    const f = doc.fields[s.name] ?? null;
    if (!f || f.status !== 'OK' || f.reviewed_at === null) {
      const rank = f?.status === 'FAILED_CHECK' ? 0 : f?.status === 'UNCERTAIN' ? 1 : !f ? 2 : 3;
      att.push({ name: s.name, field: f, group: 'ATTENTION', rank });
    } else okList.push({ name: s.name, field: f, group: 'OK' });
  }
  return [...att.sort((a, b) => a.rank - b.rank).map(({ name, field, group }) => ({ name, field, group })), ...okList];
}
export function summaryCounts(doc: DocView): { uncertain: number; failed: number; ok: number; unreviewed: number } {
  let uncertain = 0, failed = 0, ok = 0, unreviewed = 0;
  for (const f of Object.values(doc.fields)) {
    if (f.status === 'UNCERTAIN') uncertain++; else if (f.status === 'FAILED_CHECK') failed++; else if (f.status === 'OK') ok++;
    if (f.reviewed_at === null) unreviewed++;
  }
  return { uncertain, failed, ok, unreviewed };
}
export function bulkOkCount(doc: DocView): number {
  if (doc.doc_type === 'AUTO') return 0;
  const core = (CORE_FIELDS[doc.doc_type] || []) as readonly string[], names = (NAME_FIELDS[doc.doc_type] || []) as readonly string[];
  let count = 0;
  for (const [k, f] of Object.entries(doc.fields)) {
    if (f.status === 'OK' && f.reviewed_at === null && !core.includes(k) && !names.includes(k)) count++;
  }
  return count;
}
export function valueToInput(kind: 'string' | 'string[]' | 'lines', value: unknown): string {
  if (value === null || value === undefined || kind === 'lines') return '';
  return kind === 'string[]' && Array.isArray(value) ? value.join('\n') : String(value);
}
export function inputToValue(kind: 'string' | 'string[]', text: string): { ok: true; value: string | string[] | null } | { ok: false; code: 'EMPTY_ITEM' | 'TOO_MANY' | 'TOO_LONG' | 'FORBIDDEN_CHAR' } {
  if (kind === 'string') {
    if (CONTROL_OR_TAG.test(text)) return { ok: false, code: 'FORBIDDEN_CHAR' };
    const trimmed = text.trim();
    if (trimmed === '') return { ok: true, value: null };
    return Array.from(trimmed).length > 500 ? { ok: false, code: 'TOO_LONG' } : { ok: true, value: trimmed };
  }
  const lines = text.split('\n').map((s) => s.trim()).filter(Boolean);
  if (lines.length === 0) return { ok: true, value: null };
  if (lines.length > 50) return { ok: false, code: 'TOO_MANY' };
  if (lines.some((l) => CONTROL_OR_TAG.test(l))) return { ok: false, code: 'FORBIDDEN_CHAR' };
  if (lines.some((l) => Array.from(l).length > 500)) return { ok: false, code: 'TOO_LONG' };
  return { ok: true, value: lines };
}
export function buildEditBody(rev: number, field: string, value: string | string[] | null): string { return JSON.stringify({ rev, changes: [{ field, value }] }); }
export function buildConfirmFieldBody(rev: number, field: string): string { return JSON.stringify({ rev, changes: [{ field, confirm: true }] }); }
export function buildOverrideBody(rev: number, field: string, reason: string): string { return JSON.stringify({ rev, changes: [{ field, override_reason: reason }] }); }
export function buildBulkBody(rev: number): string { return JSON.stringify({ rev, confirm_ok_bulk: true }); }
export function validateOverrideReason(raw: unknown): { ok: true; reason: string } | { ok: false } {
  if (typeof raw !== 'string' || CONTROL_OR_TAG.test(raw)) return { ok: false };
  const trimmed = raw.trim(), len = Array.from(trimmed).length;
  return len >= 1 && len <= 200 ? { ok: true, reason: trimmed } : { ok: false };
}
export function candidateChoices(f: FieldView): string[] {
  if (!Array.isArray(f.candidates)) return [];
  return f.candidates.filter((c) => c && c.trim() !== '' && c !== String(f.value ?? '')).slice(0, 4);
}
export function actions(doc: DocView, access: TradeAccessView, role: string | undefined): {
  edit: boolean; confirm: boolean; remove: boolean; voidIt: boolean; lcPanel: boolean; tracking: boolean;
} {
  const canWrite = doc.doc_type === 'INVOICE' || doc.doc_type === 'AUTO' ? access.sw : access.w;
  const edit = doc.status === 'EXTRACTED' && canWrite;
  return {
    edit, confirm: edit,
    remove: canWrite && ['UPLOADED', 'EXTRACTED', 'FAILED'].includes(doc.status),
    voidIt: doc.status === 'CONFIRMED' && (role === 'master' || role === 'admin'),
    lcPanel: access.v && doc.lc_id !== null && ['EXTRACTED', 'CONFIRMED'].includes(doc.status),
    tracking: doc.status === 'CONFIRMED' && doc.doc_type === 'BL' && access.v,
  };
}
export function blockerText(b: Blocker, t: (k: string) => string): string {
  const name = fieldLabel(b.field, t);
  if (b.reason === 'REQUIRED') return t('{name} — 빈 칸입니다').replace('{name}', name);
  if (b.reason === 'UNCERTAIN') return t('{name} — 확인이 필요합니다').replace('{name}', name);
  if (b.reason === 'FAILED_CHECK') return t('{name} — 검증에 실패했습니다').replace('{name}', name);
  return t('{name} — 아직 확인하지 않았습니다').replace('{name}', name);
}
export function parseBlockers(json: unknown): Blocker[] | null {
  if (!Array.isArray(json)) return null;
  const valid = ['REQUIRED', 'UNCERTAIN', 'FAILED_CHECK', 'UNREVIEWED'], res: Blocker[] = [];
  for (const item of json) {
    if (!item || typeof item !== 'object') return null;
    const b = item as Record<string, unknown>;
    if (typeof b.field !== 'string' || !valid.includes(b.reason as string)) return null;
    res.push({ field: b.field, reason: b.reason as Blocker['reason'] });
  }
  return res;
}
export function detailErrorText(code: string | undefined, t: (k: string) => string): string {
  switch (code) {
    case 'REV_CONFLICT': return t('다른 변경이 먼저 저장되었습니다. 새로고침한 뒤 다시 시도하세요');
    case 'INVALID_STATUS': return t('지금 상태에서는 할 수 없는 작업입니다');
    case 'CONFIRM_BLOCKED': return t('남은 칸이 있어 확정할 수 없습니다');
    case 'INPUT_CHANGED': return t('대조에 쓰인 서류가 바뀌었습니다. 다시 대조하세요');
    case 'UNKNOWN_FIELD': case 'VALUE_INVALID': return t('칸 값이 올바르지 않습니다');
    case 'PRESENTATION_DATE_INVALID': return t('제시일 형식이 올바르지 않습니다');
    case 'LC_NOT_FOUND': return t('신용장을 찾을 수 없습니다. 보관됐거나 삭제됐을 수 있습니다');
    case 'DOC_NOT_FOUND': return t('서류를 찾을 수 없습니다');
    case 'NOT_CONFIRMED': return t('확정된 서류만 조회할 수 있습니다');
    case 'TRACKING_UNAVAILABLE': return t('화물 진행 조회를 지금 사용할 수 없습니다');
    case 'UPLOAD_IN_PROGRESS': case 'EXTRACT_IN_PROGRESS': return t('이미 처리 중입니다. 잠시 후 다시 시도하세요');
    case 'RATE_LIMITED': return t('잠시 후 다시 시도하세요');
    case 'FORBIDDEN': return t('이 작업을 할 권한이 없습니다');
    case 'IDEMPOTENCY_MISMATCH': return t('요청을 처리하지 못했습니다. 새로고침한 뒤 다시 시도하세요');
    case 'STORE_ERROR': return t('파일 저장소를 지금 쓸 수 없습니다');
    case 'NOT_OPEN': return tradeErrorText(code, t);
    default: return t('처리 중 오류가 발생했습니다');
  }
}
