export type EdiTransport = 'PORTAL' | 'SFTP' | 'VAN';
export type EdiFormat = 'X12_004010' | 'CUSTOM';
export type EdiPartnerStatus = 'SETUP' | 'TEST' | 'LIVE' | 'PAUSED';

export interface EdiSftpConfig {
  host: string; port: number; user: string;
  path_in: string; path_out: string; host_key_sha256: string;
}

export interface EdiPartner {
  partner_id: string; client_id: string; client_name?: string;
  transport: EdiTransport; sender_id: string; receiver_id: string;
  format: EdiFormat; require_lot: boolean; default_branch_uid?: string | null;
  mapping?: unknown; carrier_map?: Record<string, string>;
  sftp?: EdiSftpConfig | null; van?: { provider: 'MOCK' } | null;
  status: EdiPartnerStatus; setup_fee?: { state: 'UNBILLED' | 'BILLED' | 'PAID'; amount?: number };
  counters?: Record<string, number>; last_test?: { at: string; ok: boolean; code?: string } | null;
  has_secret?: boolean; secret_set_at?: string | number | null; archived_at?: string | null;
  branch_uid?: string | null; rev: number;
}

export const EDI_STATUS_REASONS = {
  TEST_REQUIRED: '먼저 접속 시험을 통과하세요',
  SETUP_FEE_UNPAID: '구축비 처리 후 운영할 수 있습니다',
  VAN_NOT_CONNECTED: 'VAN이 아직 연결되지 않았습니다',
  PARTNER_LIVE: '먼저 일시 중지하세요',
} as const;

export const EDI_MESSAGES: Record<string, string> = {
  AUTH_FAILED: '계정 또는 비밀값이 맞지 않습니다',
  HOSTKEY_MISMATCH: '서버 지문이 등록한 값과 다릅니다(보안상 연결하지 않음)',
  PATH_NOT_FOUND: '폴더가 없거나 쓸 권한이 없습니다',
  NO_WRITE_PERMISSION: '폴더가 없거나 쓸 권한이 없습니다',
  PRIVATE_IP_BLOCKED: '내부망 주소로는 연결할 수 없습니다',
  TIMEOUT: '연결 시간이 초과됐습니다',
  RELAY_UNREACHABLE: '연결 시간이 초과됐습니다',
  RELAY_DISABLED: 'EDI 전송 서버가 아직 켜지지 않았습니다',
  RELAY_HOST_NOT_ALLOWED: '전송 서버 주소가 허용 목록에 없습니다(보안상 보내지 않음)',
  SECRET_MISSING: '비밀값을 먼저 등록하세요',
  NOT_SFTP: 'SFTP 거래처만 접속 시험을 지원합니다',
  PARTNER_EXISTS: '이미 EDI 설정이 있는 거래처입니다',
  IDEMPOTENCY_KEY_REUSED: '이미 처리된 요청입니다',
  CLIENT_NOT_FOUND: '거래처를 찾을 수 없습니다',
  INVALID_INPUT: '입력값이 올바르지 않습니다',
  FIELD_NOT_ALLOWED: '허용되지 않는 필드가 포함되었습니다',
  REV_CONFLICT: '다른 사람이 먼저 고쳤습니다',
  INVALID_TRANSITION: '허용되지 않는 상태 전환입니다',
  TEST_REQUIRED: EDI_STATUS_REASONS.TEST_REQUIRED,
  SETUP_FEE_UNPAID: EDI_STATUS_REASONS.SETUP_FEE_UNPAID,
  VAN_NOT_CONNECTED: EDI_STATUS_REASONS.VAN_NOT_CONNECTED,
  PARTNER_LIVE: EDI_STATUS_REASONS.PARTNER_LIVE,
  INVALID_SECRET: '형식이 맞지 않습니다',
  EDI_SECRET_KEY_MISSING: '서버 암호화 설정이 없어 저장할 수 없습니다(코빌 담당자 문의)',
  EDI_FORBIDDEN: '권한이 없습니다',
  IDEMPOTENCY_KEY_REQUIRED: '멱등성 키가 누락되었습니다',
  PAYLOAD_TOO_LARGE: '요청 크기가 너무 큽니다',
  INVALID_JSON: '요청 형식이 올바르지 않습니다',
  UNAUTHORIZED: '인증이 필요합니다',
  INTERNAL_ERROR: '서버 내부 오류가 발생했습니다',
};

export function ediMessageFor(code: string): string {
  return EDI_MESSAGES[code] || `처리하지 못했습니다(${code})`;
}

export interface StatusActionItem {
  enabled: boolean;
  reason?: string;
  action: 'TO_TEST' | 'GO_LIVE' | 'RESUME' | 'PAUSE' | 'ARCHIVE';
}

export function statusActions(partner: Partial<EdiPartner> | null | undefined): {
  toTest: StatusActionItem; goLive: StatusActionItem; pause: StatusActionItem; archive: StatusActionItem;
} {
  const p = partner || {};
  const status = p.status || 'SETUP';
  const transport = p.transport || 'PORTAL';
  const isPaid = p.setup_fee?.state === 'PAID';
  const isMockVan = transport === 'VAN' && (!p.van || p.van.provider === 'MOCK');
  const testOk = p.last_test?.ok === true;
  const needTest = transport !== 'PORTAL' && !testOk;

  const toTestEnabled = (status === 'SETUP' || status === 'LIVE' || status === 'PAUSED') && !needTest;
  const toTestReason = needTest && status !== 'TEST' ? EDI_STATUS_REASONS.TEST_REQUIRED : undefined;

  let liveAction: 'GO_LIVE' | 'RESUME' = status === 'PAUSED' ? 'RESUME' : 'GO_LIVE';
  let liveEnabled = false;
  let liveReason: string | undefined;

  if (status === 'TEST' || status === 'PAUSED') {
    if (needTest) {
      liveReason = EDI_STATUS_REASONS.TEST_REQUIRED;
    } else if (!isPaid) {
      liveReason = EDI_STATUS_REASONS.SETUP_FEE_UNPAID;
    } else if (isMockVan) {
      liveReason = EDI_STATUS_REASONS.VAN_NOT_CONNECTED;
    } else {
      liveEnabled = true;
    }
  }

  const pauseEnabled = status === 'LIVE';
  const archiveEnabled = status !== 'LIVE' && status !== undefined;
  const archiveReason = status === 'LIVE' ? EDI_STATUS_REASONS.PARTNER_LIVE : undefined;

  return {
    toTest: { enabled: toTestEnabled, reason: toTestReason, action: 'TO_TEST' },
    goLive: { enabled: liveEnabled, reason: liveReason, action: liveAction },
    pause: { enabled: pauseEnabled, action: 'PAUSE' },
    archive: { enabled: archiveEnabled, reason: archiveReason, action: 'ARCHIVE' },
  };
}

const ID_REGEX = /^[A-Za-z0-9 ]{1,15}$/;
const HOST_KEY_REGEX = /^SHA256:[A-Za-z0-9+/]{43}=?$/;

export function validateConnection(form: Record<string, any>): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!form.sender_id || !ID_REGEX.test(form.sender_id)) errors.sender_id = 'INVALID_INPUT';
  if (!form.receiver_id || !ID_REGEX.test(form.receiver_id)) errors.receiver_id = 'INVALID_INPUT';

  if (form.transport === 'SFTP') {
    const s = form.sftp || {};
    if (!s.host || typeof s.host !== 'string' || !s.host.trim()) errors['sftp.host'] = 'INVALID_INPUT';
    const port = Number(s.port);
    if (!Number.isInteger(port) || port < 1 || port > 65535) errors['sftp.port'] = 'INVALID_INPUT';
    if (!s.user || typeof s.user !== 'string' || !s.user.trim()) errors['sftp.user'] = 'INVALID_INPUT';
    if (!s.path_in || typeof s.path_in !== 'string' || !s.path_in.trim()) errors['sftp.path_in'] = 'INVALID_INPUT';
    if (!s.path_out || typeof s.path_out !== 'string' || !s.path_out.trim()) errors['sftp.path_out'] = 'INVALID_INPUT';
    if (!s.host_key_sha256 || !HOST_KEY_REGEX.test(s.host_key_sha256)) errors['sftp.host_key_sha256'] = 'INVALID_INPUT';
  }
  return errors;
}

export function buildCreateBody(form: Record<string, any>): Record<string, any> {
  const body: Record<string, any> = {
    client_id: form.client_id, transport: form.transport,
    sender_id: form.sender_id, receiver_id: form.receiver_id,
    format: form.format || 'X12_004010', require_lot: Boolean(form.require_lot),
    default_branch_uid: form.default_branch_uid || null,
  };
  if (form.transport === 'SFTP' && form.sftp) {
    body.sftp = {
      host: form.sftp.host, port: Number(form.sftp.port), user: form.sftp.user,
      path_in: form.sftp.path_in, path_out: form.sftp.path_out, host_key_sha256: form.sftp.host_key_sha256,
    };
  } else if (form.transport === 'VAN') {
    body.van = { provider: 'MOCK' };
  }
  return body;
}

export function buildPatchBody(partner: EdiPartner, form: Record<string, any>): { rev: number; [key: string]: any } {
  const patch: { rev: number; [key: string]: any } = { rev: partner.rev };
  const keys = ['transport', 'sender_id', 'receiver_id', 'format', 'require_lot', 'default_branch_uid'] as const;
  for (const k of keys) {
    if (form[k] !== undefined && form[k] !== (partner as any)[k]) patch[k] = form[k];
  }
  if (form.transport === 'SFTP' && form.sftp) {
    const s = form.sftp;
    const cur = partner.sftp || ({} as any);
    if (
      s.host !== cur.host || Number(s.port) !== cur.port || s.user !== cur.user ||
      s.path_in !== cur.path_in || s.path_out !== cur.path_out || s.host_key_sha256 !== cur.host_key_sha256
    ) {
      patch.sftp = {
        host: s.host, port: Number(s.port), user: s.user,
        path_in: s.path_in, path_out: s.path_out, host_key_sha256: s.host_key_sha256,
      };
    }
  }
  return patch;
}

export function lastTestLabel(last_test?: { at: string; ok: boolean; code?: string } | null): string {
  if (!last_test?.at) return '—';
  try {
    const d = new Date(last_test.at);
    const parts = new Intl.DateTimeFormat('ko-KR', {
      timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(d);
    const resultText = last_test.ok ? '접속 성공' : (EDI_MESSAGES[last_test.code || ''] || '접속 실패');
    return `${resultText} (${parts})`;
  } catch {
    return '—';
  }
}
