export const DRIVER_LINK_REISSUE_DAILY_LIMIT = 10;

export type DriverLinkRevokeReason =
  | 'REISSUE'
  | 'CANCEL'
  | 'SHEET_CLOSED'
  | 'ALL_STOPS_DONE'
  | 'UNDO_WINDOW_END'
  | 'REWORK_DONE'
  | 'EXPIRED';

export function driverLinkBaseUrl(siteUrl: string | undefined): string {
  if (!siteUrl) {
    return 'https://cobilone.cobil.kr';
  }
  const trimmed = siteUrl.trim();
  if (!/^https?:\/\//i.test(trimmed)) {
    return 'https://cobilone.cobil.kr';
  }
  return trimmed.replace(/\/+$/, '');
}

export function buildDriverLinkUrl(baseUrl: string, token: string): string {
  return `${baseUrl}/driver/enter#t=${token}`;
}

export function buildDriverSmsBody(params: {
  companyName: string;
  date: string;
  stopCount: number;
  url: string;
}): string {
  const raw = params.companyName || '';
  const sanitized = raw.replace(/[\r\n\t]/g, ' ').trim();
  if (!sanitized) {
    throw new Error('COMPANY_NAME_REQUIRED');
  }
  const company = sanitized.length > 20 ? sanitized.slice(0, 20) : sanitized;
  return `[${company}] ${params.date} 배송 ${params.stopCount}곳 배차표: ${params.url}`;
}

export interface BuildDriverLinkDocParams {
  linkId: string;
  cc: string;
  sheetId: string;
  driverName: string;
  driverPhone: string;
  tokenHash: string;
  expiresAt: number;
  uid: string;
  nowMs: number;
}

export function buildDriverLinkDoc(params: BuildDriverLinkDocParams): Record<string, any> {
  return {
    id: params.linkId,
    company_code: params.cc,
    sheet_id: params.sheetId,
    driver_name: params.driverName,
    driver_phone: params.driverPhone,
    token_hash: params.tokenHash,
    token_consumed_at: null,
    pre_epoch: 0,
    pre_issued: 0,
    pre_alerted: false,
    state: 'ACTIVE',
    expires_at: params.expiresAt,
    undo_until: null,
    rework_shipment_id: null,
    issued_at: params.nowMs,
    issued_by: params.uid,
    revoked_at: null,
    revoked_by: null,
    revoked_reason: null,
    otp_state: null,
    otp_attempt_id: null,
    otp_hash: null,
    otp_created_at: null,
    otp_expires_at: null,
    otp_sends: 0,
    otp_send_day: null,
    otp_last_sent_at: null,
    otp_failed_attempts: 0,
    otp_fail_count: 0,
    session_hash: null,
    session_started_at: null,
    first_access_at: null,
    last_access_at: null,
    last_ip: null,
  };
}

export interface BuildRevokeLinkFieldsParams {
  reason: DriverLinkRevokeReason;
  uid: string;
  nowMs: number;
  preEpoch: number;
}

export function buildRevokeLinkFields(params: BuildRevokeLinkFieldsParams): Record<string, any> {
  if (typeof params.preEpoch !== 'number' || !Number.isInteger(params.preEpoch)) {
    throw new Error('LINK_PRE_EPOCH_INVALID');
  }
  return {
    state: 'REVOKED',
    revoked_at: params.nowMs,
    revoked_by: params.uid,
    revoked_reason: params.reason,
    session_hash: null,
    otp_state: null,
    otp_hash: null,
    otp_expires_at: null,
    undo_until: null,
    rework_shipment_id: null,
    pre_epoch: params.preEpoch + 1,
  };
}

export interface ReissueQuotaSheet {
  link_reissue_day?: string | null;
  link_reissue_count?: number;
}

export function reissueQuota(
  sheet: ReissueQuotaSheet,
  todayKst: string
): { allowed: boolean; day: string; count: number } {
  const isSameDay = sheet.link_reissue_day === todayKst;
  const currentCount = isSameDay ? (sheet.link_reissue_count ?? 0) : 0;
  if (currentCount >= DRIVER_LINK_REISSUE_DAILY_LIMIT) {
    return { allowed: false, day: todayKst, count: currentCount };
  }
  return { allowed: true, day: todayKst, count: currentCount + 1 };
}
