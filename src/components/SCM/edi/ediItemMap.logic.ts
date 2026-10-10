export interface EdiItemMapEntry {
  partner_sku: string;
  item_id: string;
  sku_code?: string;
  uom?: string;
  active?: boolean;
  item_name?: string;
  updated_at?: number;
  updated_by?: string;
}

export interface ImportPreviewRow {
  partner_sku: string;
  sku_code: string;
  uom: string;
  status: 'NEW' | 'UPDATE' | 'ERROR';
  item_id?: string;
  reason?: 'DUP_IN_FILE' | 'EMPTY' | 'ITEM_NOT_FOUND' | 'INVALID_SKU';
  note?: 'MULTIPLE_WAREHOUSES';
}

export interface ImportPreviewResult {
  rows: ImportPreviewRow[];
  total: number;
  valid_count: number;
  error_count: number;
}

export interface ImportSummary {
  newCount: number;
  updateCount: number;
  errorCount: number;
  applyCount: number;
}

export interface CommitErrorAction {
  message: string;
  retrySameKey?: boolean;
  resetToPreview?: boolean;
}

export const IMPORT_ROW_MESSAGES: Record<string, string> = {
  DUP_IN_FILE: '파일 안에서 중복',
  ITEM_NOT_FOUND: '우리 품목이 없습니다',
  EMPTY: '빈 칸이 있습니다',
  INVALID_SKU: '거래처 품번 형식이 맞지 않습니다',
  MULTIPLE_WAREHOUSES: '여러 창고에 같은 품목코드 — 첫 품목으로 연결',
};

export function importRowMessage(reason?: string, note?: string): string {
  if (reason && IMPORT_ROW_MESSAGES[reason]) {
    return IMPORT_ROW_MESSAGES[reason];
  }
  if (note && IMPORT_ROW_MESSAGES[note]) {
    return IMPORT_ROW_MESSAGES[note];
  }
  return '';
}

export function importSummary(preview?: {
  rows?: ImportPreviewRow[];
  total?: number;
  valid_count?: number;
  error_count?: number;
} | null): ImportSummary {
  const rows = preview?.rows || [];
  let newCount = 0;
  let updateCount = 0;
  let errorCount = 0;

  for (const r of rows) {
    if (r.status === 'NEW') newCount++;
    else if (r.status === 'UPDATE') updateCount++;
    else if (r.status === 'ERROR') errorCount++;
  }

  return {
    newCount,
    updateCount,
    errorCount,
    applyCount: newCount + updateCount,
  };
}

export function commitErrorAction(code: string): CommitErrorAction {
  if (code === 'IMPORT_IN_PROGRESS') {
    return {
      message: '같은 파일을 반영하는 중입니다. 잠시 뒤 [다시 반영]',
      retrySameKey: true,
    };
  }
  if (code === 'IDEMPOTENCY_KEY_REUSED') {
    return {
      message: '미리보기한 파일과 반영하려는 파일이 다릅니다. 파일을 다시 올려 미리보기부터 하세요',
      resetToPreview: true,
    };
  }
  if (code === 'ITEMMAP_LIMIT') {
    return {
      message: '품목 대응표는 최대 5,000개까지 등록할 수 있습니다',
    };
  }
  return {
    message: `반영에 실패했습니다(${code})`,
  };
}

export function validateSku(sku: unknown): boolean {
  if (typeof sku !== 'string') return false;
  if (/[\x00-\x1F\x7F]/.test(sku)) return false;
  const trimmed = sku.trim();
  if (!trimmed || trimmed.length > 48) return false;
  if (/[~*|^]/.test(trimmed)) return false;
  return true;
}

export function filterRows<T extends { partner_sku: string; sku_code?: string; item_name?: string }>(
  rows: T[],
  query: string
): T[] {
  if (!query || !query.trim()) return rows;
  const q = query.trim().toLowerCase();
  return rows.filter((r) => {
    const pSku = (r.partner_sku || '').toLowerCase();
    const sCode = (r.sku_code || '').toLowerCase();
    const iName = (r.item_name || '').toLowerCase();
    return pSku.includes(q) || sCode.includes(q) || iName.includes(q);
  });
}

export function itemLabel(item?: { item_name?: string; sku_code?: string; id?: string } | null): string {
  if (!item) return '';
  const name = (item.item_name || '').trim();
  const code = (item.sku_code || '').trim();
  if (name && code) return `${name} (${code})`;
  return name || code || item.id || '';
}
