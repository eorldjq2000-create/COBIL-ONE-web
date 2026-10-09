export interface PreviewLineOverlap {
  valid_from: string;
  valid_to: string;
  unit_price: number;
  can_shorten: boolean;
  shorten_to: string;
}

export interface PreviewLine {
  line_no: number;
  item_name: string;
  spec?: string;
  quote_unit_price: number;
  unit_price: number;
  rounded: boolean;
  status: 'OK' | 'BLOCKED' | 'NEEDS_CHOICE';
  reason_code?: string;
  overlap?: PreviewLineOverlap;
}

export interface PreviewResponse {
  lines: PreviewLine[];
  warnings: string[];
  can_confirm: boolean;
  plan_hash: string;
}

export interface ConvertModalState {
  quotation_id: string;
  client_id?: string;
  valid_from: string;
  valid_to: string;
  can_confirm?: boolean;
  isSubmitting?: boolean;
  resolutions?: Record<string, boolean | 'SHORTEN'>;
}

export interface PreviewRequestBody {
  quotation_id: string;
  client_id?: string;
  valid_from: string;
  valid_to: string;
  resolutions?: Record<string, 'SHORTEN'>;
}

export const REASON_CODE_KEYS: Record<string, string> = {
  ITEM_NOT_REGISTERED: 'contract.convert.reason.ITEM_NOT_REGISTERED',
  DUPLICATE_ITEM: 'contract.convert.reason.DUPLICATE_ITEM',
  NON_POSITIVE_PRICE: 'contract.convert.reason.NON_POSITIVE_PRICE',
  PRICE_OUT_OF_RANGE: 'contract.convert.reason.PRICE_OUT_OF_RANGE',
  OVERLAP_STARTED_SAME_DAY: 'contract.convert.reason.OVERLAP_STARTED_SAME_DAY',
  OVERLAP_MULTI: 'contract.convert.reason.OVERLAP_MULTI',
  OVERLAP_NOT_BEFORE: 'contract.convert.reason.OVERLAP_NOT_BEFORE',
  OVERLAP_CONTRACT: 'contract.convert.reason.OVERLAP_CONTRACT',
  OVERLAP_SHORTENABLE: 'contract.convert.reason.OVERLAP_SHORTENABLE',
  PERIODS_LIMIT: 'contract.convert.reason.PERIODS_LIMIT',
};

export const ERROR_BANNER_KEYS: Record<string, string> = {
  PREVIEW_STALE: 'contract.convert.error.PREVIEW_STALE',
  ALREADY_CONTRACTED: 'contract.convert.error.ALREADY_CONTRACTED',
  CONTRACT_FORBIDDEN: 'contract.convert.error.CONTRACT_FORBIDDEN',
  NETWORK: 'contract.convert.error.NETWORK',
};

export const WARNING_KEYS: Record<string, string> = {
  QUOTE_EXPIRED: 'contract.convert.warning.QUOTE_EXPIRED',
  ALREADY_ORDERED: 'contract.convert.warning.ALREADY_ORDERED',
  SELLER_PROFILE_MISSING: 'contract.convert.warning.SELLER_PROFILE_MISSING',
};

export function defaultValidFrom(todayKst: string): string {
  const [y, m, d] = todayKst.split('-').map(Number);
  const nextDate = new Date(Date.UTC(y, m - 1, d + 1));
  const ny = nextDate.getUTCFullYear();
  const nm = String(nextDate.getUTCMonth() + 1).padStart(2, '0');
  const nd = String(nextDate.getUTCDate()).padStart(2, '0');
  return `${ny}-${nm}-${nd}`;
}

export function canSubmit(state: ConvertModalState): boolean {
  const hasValidTo = Boolean(state.valid_to && state.valid_to.trim().length > 0);
  const hasClient = Boolean(state.client_id && state.client_id.trim().length > 0);
  const canConfirm = Boolean(state.can_confirm);
  const notSubmitting = !state.isSubmitting;
  return hasValidTo && hasClient && canConfirm && notSubmitting;
}

export function summaryCounts(lines?: PreviewLine[] | null): { blocked: number; needsChoice: number } {
  if (!lines || !Array.isArray(lines)) return { blocked: 0, needsChoice: 0 };
  let blocked = 0;
  let needsChoice = 0;
  for (const line of lines) {
    if (line.status === 'BLOCKED') blocked++;
    else if (line.status === 'NEEDS_CHOICE') needsChoice++;
  }
  return { blocked, needsChoice };
}

export function reasonMessageKey(reason_code?: string): string {
  if (!reason_code) return 'contract.convert.reason.UNKNOWN';
  return REASON_CODE_KEYS[reason_code] || 'contract.convert.reason.UNKNOWN';
}

export function errorBannerKey(code?: string): string {
  if (!code) return 'contract.convert.error.GENERIC';
  return ERROR_BANNER_KEYS[code] || 'contract.convert.error.GENERIC';
}

export function warningKeys(warnings?: string[] | null): string[] {
  if (!warnings || !Array.isArray(warnings)) return [];
  const keys: string[] = [];
  for (const w of warnings) {
    const key = WARNING_KEYS[w];
    if (key) keys.push(key);
  }
  return keys;
}

export function buildPreviewBody(state: ConvertModalState): PreviewRequestBody {
  const body: PreviewRequestBody = {
    quotation_id: state.quotation_id,
    valid_from: state.valid_from,
    valid_to: state.valid_to,
  };
  const trimmedClient = state.client_id?.trim();
  if (trimmedClient) {
    body.client_id = trimmedClient;
  }
  if (state.resolutions) {
    const activeRes: Record<string, 'SHORTEN'> = {};
    for (const [lineNo, val] of Object.entries(state.resolutions)) {
      if (val === true || val === 'SHORTEN') {
        activeRes[lineNo] = 'SHORTEN';
      }
    }
    if (Object.keys(activeRes).length > 0) {
      body.resolutions = activeRes;
    }
  }
  return body;
}

export function newIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
