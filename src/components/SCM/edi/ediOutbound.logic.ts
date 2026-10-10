import { canShipEdi, canEditEdiSettings, canDownloadRaw } from './ediAccess.logic';
import { EDI_MESSAGES } from './ediPartner.logic';

export type EdiDocumentStatus =
  | 'PARSED' | 'DRAFTED' | 'CONFIRMING' | 'CONFIRMED' | 'REJECTED'
  | 'PARSE_FAILED' | 'GENERATED' | 'SENDING' | 'SENT' | 'FAILED' | 'GIVE_UP' | 'PORTAL_EXPORTED';

export interface EdiOutboundDocumentItem {
  doc_id: string; partner_id: string; client_id?: string | null;
  direction?: 'IN' | 'OUT' | null; doc_type?: string | null; status: EdiDocumentStatus;
  po_number?: string | null; control_no?: any; parsed?: any; errors?: any;
  resent_variants?: any[]; source?: string | null; branch_uid?: string | null;
  raw_expires_at?: any; raw_purged_at?: any; created_at?: number | string | null;
  created_by?: string | null; updated_at?: number | string | null;
  reject_reason?: string | null; attempts?: number; last_error_code?: string | null;
  shipment_id?: string | null; shipment_no?: string | null; sales_order_id?: string | null;
  sent_at?: number | string | null; sent_via?: string | null; mock?: boolean;
  exported_at?: number | string | null; raw_purge_type?: 'MANUAL' | 'EXPIRED' | string | null;
  unmapped_count?: number; duplicate?: boolean;
}
export type EdiDocumentItem = EdiOutboundDocumentItem;

export const OUTBOUND_STATUS_BADGE: Record<string, { label: string; colorClass: string }> = {
  GENERATED: { label: '보낼 준비', colorClass: 'bg-blue-100 text-blue-800 dark:bg-blue-950/40 dark:text-blue-300 border-blue-200 dark:border-blue-800' },
  SENDING: { label: '보내는 중', colorClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-800' },
  SENT: { label: '보냄', colorClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800' },
  FAILED: { label: '실패', colorClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800' },
  GIVE_UP: { label: '자동 재시도 중단', colorClass: 'bg-red-100 text-red-800 dark:bg-red-950/40 dark:text-red-300 border-red-200 dark:border-red-800' },
  PORTAL_EXPORTED: { label: '양식 받음 · 입력 대기', colorClass: 'bg-purple-100 text-purple-800 dark:bg-purple-950/40 dark:text-purple-300 border-purple-200 dark:border-purple-800' },
  PARSE_FAILED: { label: '처리 실패', colorClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-800' },
};

export function outboundStatusBadge(status: string): { label: string; colorClass: string } {
  return OUTBOUND_STATUS_BADGE[status] || {
    label: status || '-',
    colorClass: 'bg-zinc-100 text-zinc-800 dark:bg-zinc-800 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700',
  };
}

export const OUTBOUND_MESSAGES: Record<string, string> = {
  USE_PORTAL_EXPORT: '포털 거래처는 양식을 받아 입력하세요',
  NOT_PORTAL: '포털 거래처가 아닙니다',
  INVALID_FORMAT: '지원하지 않는 양식입니다 (xlsx 또는 csv)',
  INVALID_DOC_TYPE: '보낼 수 없는 문서 종류입니다',
  INVALID_STATUS: '보낼 수 없는 상태입니다',
  SEND_IN_PROGRESS: '이미 전송 중입니다',
  PARTNER_PAUSED: '거래처 EDI가 일시 중지 상태입니다',
  GIVE_UP: '자동 재시도를 멈췄습니다. 원문을 받아 거래처에 직접 전달하세요',
  RELAY_DISABLED: 'EDI 전송 서버가 아직 켜지지 않았습니다',
  SECRET_MISSING: '비밀값을 먼저 등록하세요',
  EDI_SECRET_KEY_MISSING: '서버 암호화 설정이 없어 저장할 수 없습니다(코빌 담당자 문의)',
  AUTH_FAILED: '계정 또는 비밀값이 맞지 않습니다',
  HOSTKEY_MISMATCH: '서버 지문이 등록한 값과 다릅니다(보안상 연결하지 않음)',
  PATH_NOT_FOUND: '폴더가 없거나 쓸 권한이 없습니다',
  NO_WRITE_PERMISSION: '폴더가 없거나 쓸 권한이 없습니다',
  PRIVATE_IP_BLOCKED: '내부망 주소로는 연결할 수 없습니다',
  TIMEOUT: '연결 시간이 초과됐습니다',
  RELAY_UNREACHABLE: '연결 시간이 초과됐습니다',
  RELAY_HOST_NOT_ALLOWED: '전송 서버 주소가 허용 목록에 없습니다(보안상 보내지 않음)',
  RAW_PURGED: '원문 보관 기간이 지나 삭제되었습니다',
  EDI_FORBIDDEN: '권한이 없습니다',
  LEASE_EXPIRED: '전송이 시간 안에 끝나지 않아 실패로 바꿨습니다. 다시 보내 주세요.',
};

export function outboundMessageFor(code: string, details?: any): string {
  if (!code) return '오류가 발생했습니다';
  if (code === 'PARSE_FAILED') {
    const subCode = details?.errors?.[0]?.code || details?.code;
    if (subCode === 'TOO_MANY_LINES') return '줄이 200개를 넘습니다';
    if (subCode === 'PRICE_NOT_INTEGER') return '단가가 정수가 아닙니다';
    return 'EDI 문서 구문 분석에 실패했습니다';
  }
  if (OUTBOUND_MESSAGES[code]) return OUTBOUND_MESSAGES[code];
  if (EDI_MESSAGES[code]) return EDI_MESSAGES[code];
  return `오류가 발생했습니다 (${code})`;
}

export function rawPurgeMessage(type?: string | null): string {
  if (type === 'MANUAL') return '원문을 삭제했습니다';
  return '원문 보관 기간이 지나 삭제되었습니다';
}

export interface ActionState {
  enabled: boolean;
  reason?: string;
}

export interface DocumentActions {
  send: ActionState;
  resend: ActionState;
  portalExport: ActionState;
  portalDone: ActionState;
  downloadRaw: ActionState;
  deleteRaw: ActionState;
}

export function actionsForDocument(doc: any, user: unknown, partner?: any): DocumentActions {
  const isPortal = Boolean(
    doc?.transport === 'PORTAL' || doc?.is_portal || doc?.isPortal ||
    doc?.partner?.transport === 'PORTAL' || partner?.transport === 'PORTAL'
  );
  const canX = canShipEdi(user);
  const canS = canEditEdiSettings(user);
  const canDownload = canDownloadRaw(user);

  const status = doc?.status;
  const isOut = doc?.direction === 'OUT' || doc?.doc_type === 'EDI_856' || Boolean(doc?.shipment_id || doc?.shipment_no);
  const isRawPurged = Boolean(doc?.raw_purged_at);

  const sendAction: ActionState = !canX
    ? { enabled: false, reason: '권한이 없습니다' }
    : !isOut
    ? { enabled: false, reason: '보낸 문서만 다시 보낼 수 있습니다' }
    : isPortal
    ? { enabled: false, reason: '포털 거래처는 양식을 받아 입력하세요' }
    : status === 'GIVE_UP'
    ? { enabled: false, reason: '자동 재시도를 멈췄습니다. 원문을 받아 거래처에 직접 전달하세요' }
    : status === 'SENT'
    ? { enabled: false, reason: '이미 전송된 문서입니다' }
    : status !== 'GENERATED' && status !== 'FAILED'
    ? { enabled: false, reason: '보낼 수 없는 상태입니다' }
    : { enabled: true };

  const portalExportAction: ActionState = !canX
    ? { enabled: false, reason: '권한이 없습니다' }
    : !isPortal ? { enabled: false, reason: '포털 거래처가 아닙니다' } : { enabled: true };

  const portalDoneAction: ActionState = !canX
    ? { enabled: false, reason: '권한이 없습니다' }
    : status !== 'PORTAL_EXPORTED' ? { enabled: false, reason: '양식을 내려받은 뒤 완료 처리할 수 있습니다' } : { enabled: true };

  const downloadRawAction: ActionState = isRawPurged
    ? { enabled: false, reason: rawPurgeMessage(doc?.raw_purge_type) }
    : !canDownload ? { enabled: false, reason: '권한이 없습니다' } : { enabled: true };

  const deleteRawAction: ActionState = isRawPurged
    ? { enabled: false, reason: '이미 삭제된 원문입니다' }
    : !canS
    ? { enabled: false, reason: '권한이 없습니다' }
    : status === 'PARSED' || status === 'DRAFTED' || status === 'CONFIRMING'
    ? { enabled: false, reason: '확정 전에는 원문을 지울 수 없습니다' }
    : !['CONFIRMED', 'REJECTED', 'SENT', 'GIVE_UP'].includes(status)
    ? { enabled: false, reason: '삭제할 수 없는 상태입니다' }
    : { enabled: true };

  return {
    send: sendAction,
    resend: sendAction,
    portalExport: portalExportAction,
    portalDone: portalDoneAction,
    downloadRaw: downloadRawAction,
    deleteRaw: deleteRawAction,
  };
}

export function sendResultMessage(res: {
  status?: string; attempts?: number; error_code?: string; error?: string; mock?: boolean;
}): string {
  if (res.status === 'SENT') {
    return res.mock ? '보냈습니다 (시험 전송)' : '보냈습니다';
  }
  const errCode = res.error_code || res.error;
  const errMsg = errCode ? outboundMessageFor(errCode) : '';
  const errPart = errMsg ? `(${errMsg})` : '';
  const attemptsPart = typeof res.attempts === 'number' && res.attempts > 0 ? ` · 시도 ${res.attempts}회` : '';
  return `보내지 못했습니다${errPart}${attemptsPart}`;
}

export function validateDeleteReason(text: string | null | undefined): { valid: boolean; error?: string } {
  const trimmed = (text ?? '').trim();
  if (!trimmed) return { valid: false, error: '삭제 사유를 입력해주세요 (1~200자)' };
  if (trimmed.length > 200) return { valid: false, error: '삭제 사유는 200자 이하로 입력해주세요' };
  return { valid: true };
}

export function formatControlNo(controlNo: any): string {
  if (!controlNo) return '-';
  if (typeof controlNo === 'string') return controlNo;
  if (typeof controlNo === 'object') {
    const parts = [];
    if (controlNo.isa) parts.push(`ISA ${controlNo.isa}`);
    if (controlNo.st) parts.push(`ST ${controlNo.st}`);
    return parts.length > 0 ? parts.join(' / ') : '-';
  }
  return String(controlNo);
}

export function queryForOutboundTab(
  tab: 'outbound' | 'failed', partnerId?: string
): { direction?: string; status?: string; partner_id?: string } {
  const p = partnerId?.trim() || undefined;
  if (tab === 'outbound') return p ? { direction: 'OUT', partner_id: p } : { direction: 'OUT' };
  return p ? { status: 'PARSE_FAILED,FAILED,GIVE_UP', partner_id: p } : { status: 'PARSE_FAILED,FAILED,GIVE_UP' };
}
