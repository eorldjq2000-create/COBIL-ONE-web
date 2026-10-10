/**
 * P-12 포털 모달 순수 비즈니스 로직
 * portalUserList.ts:67~74 출처 상태 문장 처리
 */

export interface PortalAuthContext { isMasterOrAdmin: boolean; canWriteSales: boolean; canApproveOrders: boolean; }

export const STATUS_TEXT = {
  RESET_PENDING: '재설정 메일 인증 대기 — 안 되면 재설정 링크 다시 만들기',
  EXPIRED: '인증 기한 지남 — 다시 초대',
  LEASE_REGEX: /^메일 인증 대기 · (.+) 까지$/,
  ACTIVE: 'ACTIVE',
  DISABLED: 'DISABLED',
} as const;

export function canShowPortalButton(auth: PortalAuthContext): boolean {
  return auth.isMasterOrAdmin || (auth.canWriteSales && auth.canApproveOrders);
}

export type ClassifiedUserKind = 'ACTIVE' | 'DISABLED' | 'PENDING_LEASE' | 'PENDING_EXPIRED' | 'PENDING_RESET' | 'UNKNOWN';
export interface ClassifiedUserStatus { kind: ClassifiedUserKind; untilMs?: number; }

export function classifyUserStatus(status: string): ClassifiedUserStatus {
  if (status === STATUS_TEXT.ACTIVE) return { kind: 'ACTIVE' };
  if (status === STATUS_TEXT.DISABLED) return { kind: 'DISABLED' };
  if (status === STATUS_TEXT.EXPIRED) return { kind: 'PENDING_EXPIRED' };
  if (status.startsWith('재설정 메일 인증 대기')) return { kind: 'PENDING_RESET' };
  const match = STATUS_TEXT.LEASE_REGEX.exec(status);
  if (match && match[1]) {
    const parsed = Date.parse(match[1]);
    if (Number.isFinite(parsed)) return { kind: 'PENDING_LEASE', untilMs: parsed };
  }
  return { kind: 'UNKNOWN' };
}

export function statusLabel(c: ClassifiedUserStatus, t: (k: string) => string): string {
  if (c.kind === 'ACTIVE') return t('사용 중');
  if (c.kind === 'DISABLED') return t('중지');
  if (c.kind === 'PENDING_EXPIRED') return t('인증 기한 지남 — 다시 초대');
  if (c.kind === 'PENDING_RESET') return t('재설정 메일 인증 대기 — 안 되면 재설정 링크 다시 만들기');
  if (c.kind === 'PENDING_LEASE') {
    const untilStr = c.untilMs ? formatKstMdHm(c.untilMs) : '';
    return t('메일 인증 대기 · {until} 까지').replace('{until}', untilStr);
  }
  return t('상태 확인 필요');
}

export function userActions(kind: ClassifiedUserKind): { resetLink: boolean; disable: boolean; reinvite: boolean } {
  switch (kind) {
    case 'ACTIVE': return { resetLink: true, disable: true, reinvite: false };
    case 'PENDING_LEASE': return { resetLink: false, disable: true, reinvite: false };
    case 'PENDING_RESET': return { resetLink: true, disable: true, reinvite: false };
    case 'PENDING_EXPIRED': return { resetLink: false, disable: true, reinvite: true };
    case 'DISABLED': return { resetLink: false, disable: false, reinvite: true };
    default: return { resetLink: false, disable: false, reinvite: false };
  }
}

export function formatKstMdHm(ms: number): string {
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(ms));
  const m = parts.find((p) => p.type === 'month')?.value ?? '00';
  const d = parts.find((p) => p.type === 'day')?.value ?? '00';
  const h = parts.find((p) => p.type === 'hour')?.value ?? '00';
  const min = parts.find((p) => p.type === 'minute')?.value ?? '00';
  return `${m}-${d} ${h}:${min}`;
}

export function formatKstDate(ms: number): string {
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date(ms));
  const y = parts.find((p) => p.type === 'year')?.value ?? '0000';
  const m = parts.find((p) => p.type === 'month')?.value ?? '00';
  const d = parts.find((p) => p.type === 'day')?.value ?? '00';
  return `${y}-${m}-${d}`;
}

export function remainingDays(expiresAt: number, nowMs: number): number {
  return Math.max(0, Math.ceil((expiresAt - nowMs) / 86_400_000));
}

export function inviteLabel(
  inv: { expires_at: number; expired?: boolean; cooling_until?: number; purpose?: 'INVITE' | 'RESET' },
  nowMs: number,
  t: (k: string) => string
): string {
  const isExpired = Boolean(inv.expired) || inv.expires_at <= nowMs;
  let label = isExpired ? t('만료됨') : t('{n}일 남음').replace('{n}', String(remainingDays(inv.expires_at, nowMs)));
  if (inv.cooling_until && inv.cooling_until > nowMs) {
    label = label + ' · ' + t('확인 코드 오입력으로 잠시 쉬는 중');
  }
  if (inv.purpose === 'RESET') {
    label = t('비밀번호 재설정') + ' · ' + label;
  }
  return label;
}

export type InviteValidationResult =
  | { ok: true; email: string; name: string }
  | { ok: false; field: 'email' | 'name'; code: 'EMAIL_REQUIRED' | 'EMAIL_FORMAT' | 'NAME_REQUIRED' | 'NAME_TOO_LONG' };

export function validateInviteInput(input: { email: string; name: string }): InviteValidationResult {
  const trimmedEmail = input.email.trim();
  const trimmedName = input.name.trim();
  if (!trimmedEmail) return { ok: false, field: 'email', code: 'EMAIL_REQUIRED' };
  if (!/^[^\s@]+@[^\s@]+$/.test(trimmedEmail)) return { ok: false, field: 'email', code: 'EMAIL_FORMAT' };
  if (!trimmedName) return { ok: false, field: 'name', code: 'NAME_REQUIRED' };
  if (Array.from(trimmedName).length > 40) return { ok: false, field: 'name', code: 'NAME_TOO_LONG' };
  return { ok: true, email: trimmedEmail, name: trimmedName };
}

export function validateDisableReason(raw: string): { ok: true; reason: string } | { ok: false } {
  const trimmed = raw.trim();
  const len = Array.from(trimmed).length;
  if (len >= 1 && len <= 200) return { ok: true, reason: trimmed };
  return { ok: false };
}

export function formatCode(code: string): string {
  return /^\d{6}$/.test(code) ? Array.from(code).join(' ') : code;
}

export function buildMailto(params: { email: string; subject: string; body: string; code: string }): string | null {
  if (params.code && (params.body.includes(params.code) || params.subject.includes(params.code))) return null;
  return `mailto:${encodeURIComponent(params.email)}?subject=${encodeURIComponent(params.subject)}&body=${encodeURIComponent(params.body)}`;
}

export function portalErrorText(code: string | null | unknown, t: (k: string) => string): string {
  switch (code) {
    case 'INVALID_EMAIL': return t('이메일 형식이 올바르지 않습니다');
    case 'EMAIL_NOT_ALLOWED': return t('이 이메일은 포털 계정으로 쓸 수 없습니다(이미 다른 코빌원 계정에 쓰임)');
    case 'EMAIL_IN_OTHER_PORTAL': return t('다른 회사 포털에서 쓰는 이메일입니다. 다른 이메일로 초대하세요');
    case 'ALREADY_ACTIVE': return t('이미 가입한 담당자입니다. 비밀번호 재설정 링크를 만드세요');
    case 'INVITE_QUOTA': return t('대기 중인 초대가 너무 많습니다. 안 쓰는 초대를 취소하세요');
    case 'CONFIG_PUBLIC_APP_URL': return t('초대 링크 주소가 설정되지 않았습니다. 관리자에게 문의하세요');
    case 'PORTAL_ADMIN_FORBIDDEN':
    case 'PORTAL_SETTINGS_FORBIDDEN':
    case 'PORTAL_ACCESS_LOGS_FORBIDDEN': return t('권한이 없습니다');
    case 'NOT_FOUND': return t('대상을 찾을 수 없습니다. 목록을 새로 불러옵니다');
    case 'USE_REINVITE': return t('사용 중지된 계정입니다. [다시 초대]를 이용하세요');
    case 'INVITE_NOT_PENDING':
    case 'INVITE_ALREADY_USED': return t('이미 처리된 초대입니다');
    case 'LINK_NOT_AVAILABLE': return t('이미 처리된 요청이라 링크를 다시 보여 드릴 수 없습니다. [재발송]으로 새 링크를 만드세요');
    case 'INVALID_INPUT': case 'INVALID_HEADER': case 'INVALID_QUERY': case 'INVALID_JSON': case 'IDEMPOTENCY_KEY_REUSED':
      return t('요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요');
    default: return t('처리 중 오류가 발생했습니다');
  }
}

export function logActionLabel(action: string | unknown, t: (k: string) => string): string {
  switch (action) {
    case 'LOGIN': return t('로그인');
    case 'LOGIN_FAIL': return t('로그인 실패');
    case 'LOCKED': return t('잠김');
    case 'LOGOUT': return t('로그아웃');
    case 'VIEW_LEDGER': return t('원장 조회');
    case 'DOWNLOAD_DELIVERY_NOTE': return t('거래명세서 받기');
    case 'PASSWORD_CHANGE': return t('비밀번호 변경');
    case 'ACCEPT_PENDING': return t('가입(메일 인증 전)');
    case 'ACCEPT': return t('가입 완료');
    case 'RESET_DONE': return t('비밀번호 재설정 완료');
    case 'ACCEPT_CODE_FAIL': return t('확인 코드 오입력');
    case 'INVITE_COOLDOWN': return t('초대 잠시 쉼');
    case 'EMAIL_VERIFY_FAIL': return t('메일 인증 실패');
    case 'DENIED': return t('거부');
    default: return t('기타');
  }
}

export function logFlagLabels(flags: string[] | unknown, t: (k: string) => string): string[] {
  if (!Array.isArray(flags)) return [];
  const result: string[] = [];
  for (const flag of flags) {
    if (flag === 'SCOPE_MISMATCH') result.push(t('다른 거래처 조회 시도'));
    else if (flag === 'FOREIGN_IP') result.push(t('해외 접속'));
    else if (flag === 'CODE_RETRY') result.push(t('코드를 틀린 뒤 성공'));
    else if (flag === 'NEW_DEVICE') result.push(t('새 기기'));
  }
  return result;
}

export function logAtToMs(at: unknown): number | null {
  if (typeof at === 'number' && Number.isFinite(at)) return at;
  if (at && typeof at === 'object') {
    const o = at as Record<string, unknown>;
    if (typeof o._seconds === 'number' && typeof o._nanoseconds === 'number') {
      return o._seconds * 1000 + Math.floor(o._nanoseconds / 1e6);
    }
  }
  return null;
}

export function nameByUid(users: Array<{ uid: string; name: string }>, uid: string, t: (k: string) => string): string {
  const found = users.find((u) => u.uid === uid);
  return found ? found.name : t('알 수 없음');
}
