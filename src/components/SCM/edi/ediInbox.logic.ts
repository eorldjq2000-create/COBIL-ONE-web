import { toKstDateString } from '@/lib/kst';

export interface EdiDocLine {
  line_no: number;
  partner_sku: string;
  qty: number;
  uom: string;
  unit_price: number;
  item_id: string | null;
  match: 'OK' | 'UNMAPPED' | 'INACTIVE';
  sku_code: string | null;
}

export interface EdiDocumentItem {
  doc_id: string;
  partner_id: string;
  client_id?: string | null;
  direction?: 'IN' | 'OUT';
  status: 'PARSED' | 'DRAFTED' | 'CONFIRMING' | 'CONFIRMED' | 'REJECTED';
  po_number?: string | null;
  parsed?: { po_date?: string; delivery_date?: string; ship_to?: { name?: string; code?: string }; lines?: EdiDocLine[] } | null;
  errors?: any;
  resent_variants?: any[];
  created_at?: number | string | null;
  reject_reason?: string | null;
  sales_order_id?: string | null;
  raw_purge_type?: string | null;
  unmapped_count?: number;
  duplicate?: boolean;
}

export const INBOX_MESSAGES: Record<string, string> = {
  NOT_X12: 'X12 형식 파일이 아닙니다',
  INVALID_ENCODING: '지원하지 않는 인코딩입니다 (UTF-8 필요)',
  EMPTY_FILE: '빈 파일입니다',
  PAYLOAD_TOO_LARGE: '파일 크기가 제한을 초과했습니다',
  RECEIVER_MISMATCH: '수신처 식별자가 일치하지 않습니다',
  SENDER_MISMATCH: '송신처 식별자가 거래처 설정과 일치하지 않습니다',
  FILTER_NOT_SUPPORTED: '지원하지 않는 검색 조건입니다',
  CONFIRM_IN_PROGRESS: '다른 사람이 확정 중입니다',
  ALREADY_CONFIRMED: '이미 확정된 발주입니다',
  CREDIT_LIMIT_EXCEEDED: '거래처 신용 한도를 초과했습니다',
  INVALID_REASON: '반려 사유를 올바르게 입력해주세요 (1~200자)',
  EDI_FORBIDDEN: '권한이 없습니다',
};

export function inboxMessageFor(code: string, details?: any): string {
  if (code === 'PARSE_FAILED') {
    const subCode = details?.errors?.[0]?.code || details?.code;
    if (subCode === 'TOO_MANY_LINES') return '줄이 200개를 넘습니다';
    if (subCode === 'PRICE_NOT_INTEGER') return '단가가 정수가 아닙니다';
    return 'EDI 문서 구문 분석에 실패했습니다';
  }
  if (code === 'PO_RESENT_DIFFERENT') {
    const po = details?.po_number || details?.documents?.[0]?.po_number;
    return po
      ? `발주번호 ${po}가 내용이 바뀌어 다시 왔습니다. 거래처에 확인하세요`
      : '발주번호가 내용이 바뀌어 다시 왔습니다. 거래처에 확인하세요';
  }
  if (code === 'LINES_UNMAPPED') {
    const cnt = details?.count ?? details?.unmapped_count;
    return typeof cnt === 'number'
      ? `연결되지 않은 품목이 ${cnt}개 있습니다`
      : '연결되지 않은 품목이 있습니다';
  }
  if (code === 'RAW_PURGED') {
    return details?.raw_purge_type === 'MANUAL'
      ? '원문을 삭제했습니다'
      : '원문 보관 기간이 지나 삭제되었습니다';
  }
  if (INBOX_MESSAGES[code]) return INBOX_MESSAGES[code];
  return code ? `오류가 발생했습니다 (${code})` : '오류가 발생했습니다';
}

const BADGE_MAP: Record<string, { label: string; colorClass: string }> = {
  DRAFTED: {
    label: '초안',
    colorClass: 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300 border-blue-200 dark:border-blue-800',
  },
  CONFIRMING: {
    label: '확정 중',
    colorClass: 'bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300 border-purple-200 dark:border-purple-800',
  },
  CONFIRMED: {
    label: '확정',
    colorClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
  },
  REJECTED: {
    label: '반려',
    colorClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800',
  },
};

export function statusBadge(status: string, unmappedCount = 0): { label: string; colorClass: string } {
  if (status === 'PARSED') {
    return {
      label: `초안 · 연결 안 됨 ${unmappedCount}`,
      colorClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800',
    };
  }
  return BADGE_MAP[status] || {
    label: status || '-',
    colorClass: 'bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700',
  };
}

export function uploadSummary(documents: Array<{ duplicate?: boolean }>): string {
  const list = Array.isArray(documents) ? documents : [];
  const dupCount = list.filter((d) => Boolean(d.duplicate)).length;
  const newCount = list.length - dupCount;
  return `새 발주 ${newCount}건 / 이미 받은 것 ${dupCount}건`;
}

export function draftTotals(lines?: Array<{ qty?: number; unit_price?: number }>): number {
  if (!Array.isArray(lines)) return 0;
  const sum = lines.reduce((acc, line) => {
    const q = Number(line.qty) || 0;
    const p = Number(line.unit_price) || 0;
    return acc + q * p;
  }, 0);
  return Math.round(sum);
}

export function canConfirm(doc: {
  status?: string;
  unmapped_count?: number;
  parsed?: { lines?: Array<{ match?: string; item_id?: string | null; [key: string]: any }> } | null;
} | null | undefined): boolean {
  if (!doc || doc.status !== 'DRAFTED') return false;
  if (typeof doc.unmapped_count === 'number' && doc.unmapped_count > 0) return false;
  const lines = doc.parsed?.lines;
  if (Array.isArray(lines)) {
    const hasUnmapped = lines.some((l) => l.match === 'UNMAPPED' || !l.item_id);
    if (hasUnmapped) return false;
  }
  return true;
}

export interface FilterRangeResult<T> extends Array<T> {
  docs: T[];
  error?: string;
}

export function filterByRange<T extends { created_at?: string | number | null }>(
  docs: T[],
  from?: string,
  to?: string
): FilterRangeResult<T> {
  const makeResult = (arr: T[], err?: string): FilterRangeResult<T> => {
    const res = [...arr] as FilterRangeResult<T>;
    res.docs = arr;
    if (err) res.error = err;
    return res;
  };

  if (from && to) {
    const fromTime = new Date(`${from}T00:00:00+09:00`).getTime();
    const toTime = new Date(`${to}T00:00:00+09:00`).getTime();
    const diffDays = Math.round((toTime - fromTime) / (24 * 60 * 60 * 1000));
    if (diffDays > 366) return makeResult([], 'RANGE_TOO_LONG');
    if (diffDays < 0) return makeResult([]);
  }

  const filtered = docs.filter((doc) => {
    if (!doc.created_at) return false;
    const docKstDate = toKstDateString(new Date(doc.created_at));
    if (from && docKstDate < from) return false;
    if (to && docKstDate > to) return false;
    return true;
  });

  return makeResult(filtered);
}

export function queryForTab(
  tab: 'inbound' | 'rejected',
  partnerId?: string
): { direction: 'IN'; status?: string; partner_id?: string } {
  const pId = partnerId?.trim();
  if (pId) return { direction: 'IN', partner_id: pId };
  return { direction: 'IN', status: tab === 'inbound' ? 'PARSED,DRAFTED,CONFIRMING,CONFIRMED' : 'REJECTED' };
}

export function parseFilename(contentDisposition: string | null | undefined, fallback = 'document.edi'): string {
  if (!contentDisposition) return fallback;
  const matchRfc5987 = contentDisposition.match(/filename\*=(?:UTF-8|utf-8)''([^;]+)/i);
  if (matchRfc5987?.[1]) {
    try {
      return decodeURIComponent(matchRfc5987[1].trim());
    } catch { /* ignore */ }
  }
  const matchStandard = contentDisposition.match(/filename="?([^";]+)"?/i);
  return matchStandard?.[1]?.trim() || fallback;
}
