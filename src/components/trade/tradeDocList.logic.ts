import { formatKstDate } from '@/lib/kst';

export type TradeAccessView = { sw: boolean; w: boolean; v: boolean };

export function deriveAccess(params: {
  role?: string | null; canWriteSales?: boolean; canManageWarehouse?: boolean; canViewSales?: boolean;
}): TradeAccessView {
  if (params.role === 'viewer') return { sw: false, w: false, v: false };
  if (params.role === 'master' || params.role === 'admin') return { sw: true, w: true, v: true };
  const sw = Boolean(params.canWriteSales);
  return { sw, w: sw || Boolean(params.canManageWarehouse), v: sw || Boolean(params.canViewSales) };
}

export const TRADE_TABS = ['ALL', 'REVIEW', 'CONFIRMED', 'FAILED', 'VOID'] as const;
export type TradeTab = (typeof TRADE_TABS)[number];

export function tabToStatus(tab: TradeTab): string | null {
  if (tab === 'REVIEW') return 'EXTRACTED';
  if (tab === 'CONFIRMED' || tab === 'FAILED' || tab === 'VOID') return tab;
  return null;
}

export function tabLabel(tab: TradeTab, t: (k: string) => string): string {
  const map: Record<TradeTab, string> = { ALL: t('전체'), REVIEW: t('확인 필요'), CONFIRMED: t('확정됨'), FAILED: t('실패'), VOID: t('취소됨') };
  return map[tab];
}

export function buildListRequest(params: { tab: TradeTab; lcId: string | null; cursor: string | null }): {
  url: string; init: { method: 'GET' };
} {
  const parts: string[] = [];
  if (params.lcId !== null) parts.push(`lc_id=${encodeURIComponent(params.lcId)}`);
  else {
    const st = tabToStatus(params.tab);
    if (st !== null) parts.push(`status=${encodeURIComponent(st)}`);
  }
  if (params.cursor !== null) parts.push(`cursor=${encodeURIComponent(params.cursor)}`);
  const query = parts.length > 0 ? `?${parts.join('&')}` : '';
  return { url: `/api/v2/r/trade-documents${query}`, init: { method: 'GET' } };
}

export function buildLcListRequest(): { url: string; init: { method: 'GET' } } {
  return { url: '/api/v2/r/letter-of-credits', init: { method: 'GET' } };
}
export function selectTab(state: { tab: TradeTab; lcId: string | null }, tab: TradeTab): { tab: TradeTab; lcId: string | null } {
  return { tab, lcId: null };
}
export function selectLc(state: { tab: TradeTab; lcId: string | null }, lcId: string | null): { tab: TradeTab; lcId: string | null } {
  return { tab: 'ALL', lcId };
}

export type ListRow = {
  id: string;
  doc_type: 'BL' | 'INVOICE' | 'PACKING' | 'AUTO';
  key_value: string;
  status: string;
  uncertain_count: number;
  created_at: number;
  lc_summary: { lc_id: string; counts: { match: number; candidate: number; unverifiable: number } } | null;
};

function parseRowDoc(it: Record<string, unknown>): ListRow | null {
  if (typeof it.id !== 'string') return null;
  const keyVal = typeof it.document_no === 'string' ? it.document_no : (typeof it.key_value === 'string' ? it.key_value : it.id);
  const rawType = typeof it.document_type === 'string' ? it.document_type : (typeof it.doc_type === 'string' ? it.doc_type : null);
  if (!rawType || !['BL', 'INVOICE', 'PACKING', 'AUTO'].includes(rawType)) return null;
  const docType = rawType as ListRow['doc_type'];
  const created_at = typeof it.created_at === 'number' && Number.isFinite(it.created_at) ? it.created_at
    : (typeof it.created_at === 'string' && Number.isFinite(Date.parse(it.created_at)) ? Date.parse(it.created_at) : Date.now());
  return { id: it.id, doc_type: docType, key_value: keyVal, status: typeof it.status === 'string' ? it.status : 'DRAFT', uncertain_count: typeof it.uncertain_count === 'number' ? it.uncertain_count : 0, created_at, lc_summary: null };
}

export function parseListResponse(json: unknown): { ok: true; docs: ListRow[]; nextCursor: string | null } | { ok: false } {
  if (typeof json !== 'object' || !json) return { ok: false };
  const d = json as Record<string, unknown>;
  const nextCursor = typeof d.next_cursor === 'string' ? d.next_cursor : null;
  if (Array.isArray(d.rows)) {
    const docs = d.rows.map(r => (typeof r === 'object' && r ? parseRowDoc(r as Record<string, unknown>) : null));
    if (docs.some(doc => !doc)) return { ok: false };
    return { ok: true, docs: docs as ListRow[], nextCursor };
  }
  if (!Array.isArray(d.docs)) return { ok: false };
  const docs: ListRow[] = [];
  const allowed = new Set(['BL', 'INVOICE', 'PACKING', 'AUTO']);
  for (const item of d.docs) {
    if (typeof item !== 'object' || !item) return { ok: false };
    const it = item as Record<string, unknown>;
    if (typeof it.id !== 'string' || typeof it.key_value !== 'string' || typeof it.status !== 'string') return { ok: false };
    if (typeof it.doc_type !== 'string' || !allowed.has(it.doc_type)) return { ok: false };
    if (typeof it.created_at !== 'number' || !Number.isFinite(it.created_at)) return { ok: false };
    if (typeof it.uncertain_count !== 'number' || !Number.isFinite(it.uncertain_count)) return { ok: false };
    let lc_summary: ListRow['lc_summary'] = null;
    if (typeof it.lc_summary === 'object' && it.lc_summary !== null) {
      const ls = it.lc_summary as Record<string, unknown>;
      const counts = ls.counts as Record<string, unknown> | undefined;
      if (typeof ls.lc_id === 'string' && typeof counts === 'object' && counts !== null &&
          typeof counts.match === 'number' && typeof counts.candidate === 'number' && typeof counts.unverifiable === 'number') {
        lc_summary = { lc_id: ls.lc_id, counts: { match: counts.match, candidate: counts.candidate, unverifiable: counts.unverifiable } };
      }
    }
    docs.push({ id: it.id, doc_type: it.doc_type as ListRow['doc_type'], key_value: it.key_value, status: it.status,
      uncertain_count: it.uncertain_count, created_at: it.created_at, lc_summary });
  }
  return { ok: true, docs, nextCursor };
}

export function parseLcListResponse(json: unknown): { ok: true; lcs: { id: string; lcNumber: string }[] } | { ok: false } {
  if (typeof json !== 'object' || !json) return { ok: false };
  const rawLcs = ('rows' in json && Array.isArray((json as { rows: unknown }).rows))
    ? (json as { rows: unknown[] }).rows
    : (('lcs' in json && Array.isArray((json as { lcs: unknown }).lcs)) ? (json as { lcs: unknown[] }).lcs : null);
  if (!rawLcs) return { ok: false };
  const lcs: { id: string; lcNumber: string }[] = [];
  for (const item of rawLcs) {
    if (typeof item === 'object' && item !== null) {
      const it = item as Record<string, unknown>;
      const lcNum = typeof it.lc_no === 'string' ? it.lc_no : (typeof it.lc_number === 'string' ? it.lc_number : null);
      if (typeof it.id === 'string' && lcNum && typeof it.archived_at !== 'number') lcs.push({ id: it.id, lcNumber: lcNum });
    }
  }
  return { ok: true, lcs };
}

export function filterRowsByKeyword(rows: ListRow[], keyword: string): ListRow[] {
  const kw = keyword.trim().toLowerCase();
  return kw ? rows.filter(r => r.key_value.toLowerCase().includes(kw)) : rows;
}

export function mergePages(prev: ListRow[], next: ListRow[]): ListRow[] {
  const seen = new Set(prev.map(r => r.id));
  return [...prev, ...next.filter(r => !seen.has(r.id))];
}

export function docTypeLabel(type: string, t: (k: string) => string): string {
  switch (type) {
    case 'BL': return t('B/L');
    case 'INVOICE': return t('상업송장');
    case 'PACKING': return t('포장명세서');
    default: return t('자동 분류 전');
  }
}

export function statusLabel(status: string, t: (k: string) => string): string {
  switch (status) {
    case 'UPLOADING': return t('올리는 중');
    case 'UPLOADED': return t('읽기 대기');
    case 'EXTRACTING':
    case 'RETRYING': return t('읽는 중');
    case 'EXTRACTED': return t('확인 필요');
    case 'CONFIRMED': return t('확정됨');
    case 'FAILED': return t('실패');
    case 'VOID': return t('취소됨');
    default: return t('상태 확인 필요');
  }
}

export function uncertainText(row: ListRow, t: (k: string) => string): string {
  return row.status === 'EXTRACTED' && row.uncertain_count > 0 ? t('{n}칸').replace('{n}', String(row.uncertain_count)) : '—';
}
export function lcSummaryText(row: ListRow, lcs: { id: string; lcNumber: string }[], t: (k: string) => string): string {
  if (!row.lc_summary) return '—';
  const match = lcs.find(l => l.id === row.lc_summary!.lc_id);
  const base = match ? match.lcNumber : t('신용장');
  return row.lc_summary.counts.candidate > 0 ? `${base} · ${t('불일치 후보 {n}').replace('{n}', String(row.lc_summary.counts.candidate))}` : base;
}
export function rowDate(ms: number): string { return formatKstDate(ms); }
export function isNotOpen(code: string | undefined): boolean { return code === 'NOT_OPEN'; }
export function parseErrorCode(json: unknown): string | undefined {
  return typeof json === 'object' && json !== null && 'code' in json && typeof (json as { code: unknown }).code === 'string'
    ? (json as { code: string }).code : undefined;
}

export function tradeErrorText(code: string | undefined, t: (k: string) => string): string {
  switch (code) {
    case 'INSUFFICIENT_TOKENS': return t('AI 코인이 부족합니다. 코인을 충전한 뒤 다시 시도하세요');
    case 'RATE_LIMITED': return t('잠시 후 다시 시도하세요');
    case 'FORBIDDEN': case 'UNAUTHORIZED': return t('이 작업을 할 권한이 없습니다');
    case 'NOT_OPEN': return t('무역 서류 인식은 준비 중입니다.');
    case 'UNSUPPORTED_TYPE': case 'TOO_MANY_FILES': case 'FILE_TOO_LARGE': case 'INVALID_INPUT': case 'PAYLOAD_TOO_LARGE':
      return t('파일 형식이나 크기를 확인하세요 (PDF 1개 또는 사진 20장까지, 합계 15MB)');
    case 'TYPE_MISMATCH': case 'PDF_CORRUPT': case 'IMAGE_CORRUPT': return t('파일이 손상되었거나 형식이 맞지 않습니다');
    case 'PDF_ENCRYPTED': case 'PDF_UNSAFE': return t('암호가 걸렸거나 안전하지 않은 파일입니다. 요금은 부과되지 않습니다');
    case 'TOO_MANY_PAGES': return t('쪽수가 너무 많습니다 (100쪽까지)');
    case 'IMAGE_TOO_LARGE': return t('이미지 해상도가 너무 큽니다');
    case 'HASH_MISMATCH': case 'SIZE_MISMATCH': case 'UPLOAD_MISSING': case 'UPLOAD_PUT_FAILED':
      return t('파일 올리기에 실패했습니다. 같은 파일로 다시 시도하세요');
    case 'UPLOAD_IN_PROGRESS': case 'EXTRACT_IN_PROGRESS': return t('이미 처리 중입니다. 잠시 후 목록에서 확인하세요');
    case 'IDEMPOTENCY_MISMATCH': case 'INVALID_IDEMPOTENCY_KEY': return t('요청을 처리하지 못했습니다. 창을 닫았다가 다시 시도하세요');
    case 'LC_NOT_FOUND': return t('선택한 신용장을 찾을 수 없습니다');
    case 'ALREADY_EXTRACTED': return t('이미 읽은 서류입니다');
    case 'EXTRACT_FAILED': case 'TIMEOUT': case 'EMPTY': case 'UNKNOWN_TYPE': return t('서류를 읽지 못했습니다. 이용 요금은 돌려드렸습니다');
    case 'EXTRACT_FAILED_NO_REFUND': return t('서류를 읽지 못했습니다. 고객센터에 문의하세요');
    case 'STORE_ERROR': case 'TRADE_STORAGE_NOT_CONFIGURED': return t('파일 저장소를 지금 쓸 수 없습니다. 잠시 후 다시 시도하세요');
    default: return t('처리 중 오류가 발생했습니다');
  }
}
