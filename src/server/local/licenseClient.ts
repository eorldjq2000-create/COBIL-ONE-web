import * as jose from 'jose';

export type LicenseAlertStage = 'NONE' | '30D' | '7D' | '1D' | 'EXPIRED';
export type LicensePlan = 'TRIAL_14D' | 'LICENSE_3Y';

export interface VerifiedOfflineTicket {
  sub: string; session_version: number; device_fingerprint: string;
  license_expires_at: string; plan: LicensePlan; sales_channel: string | null;
  exp: number; iat: number;
}

export interface LicenseStatusResult {
  active: boolean; valid: boolean; source: 'ONLINE' | 'OFFLINE_TICKET' | 'UNREGISTERED';
  user_id?: string; plan?: LicensePlan; salesChannel?: string | null;
  licenseExpiresAt?: string; offlineGraceUntil?: string;
  daysRemaining: number; dDayLabel: string; readOnly: boolean; alertStage: LicenseAlertStage;
}

export class LicenseClientError extends Error {
  readonly code: string;
  readonly statusCode: number;
  readonly publicMessage: string;
  constructor(code: string, statusCode: number, publicMessage: string) {
    super(publicMessage);
    this.name = 'LicenseClientError';
    this.code = code;
    this.statusCode = statusCode;
    this.publicMessage = publicMessage;
  }
}

const DAY_MS = 86_400_000;
const ALLOWED_ALGS = new Set(['EdDSA', 'ES256', 'RS256']);
const keyCache = new Map<string, jose.KeyLike>();
const PUBLIC_MESSAGES: Record<string, string> = {
  CODE_NOT_FOUND: '유효하지 않은 라이선스 코드입니다',
  CODE_ALREADY_ACTIVATED: '이미 사용된 라이선스 코드입니다',
  CODE_REVOKED: '폐기된 라이선스 코드입니다',
  CODE_EXPIRED: '만료된 라이선스 코드입니다',
  TRIAL_ALREADY_USED: '이미 체험판 또는 라이선스가 등록된 계정입니다',
  LICENSE_EXPIRED: '라이선스 기간이 만료되었습니다',
  LICENSE_SUSPENDED: '이용이 정지된 라이선스입니다',
  USER_NOT_FOUND: '대상 라이선스 정보를 찾을 수 없습니다',
  SESSION_KICKED_BY_NEW_DEVICE: '다른 기기에서 로그인되어 현재 세션이 종료되었습니다',
  INVALID_TOKEN: '유효하지 않거나 만료된 라이선스 티켓입니다',
  SESSION_SUPERSEDED: '다른 PC에서 로그인되어 이 PC의 라이선스 세션이 종료되었습니다',
  LICENSE_INACTIVE: '라이선스를 찾을 수 없거나 사용할 수 없습니다',
  DEVICE_MISMATCH: '이 PC에 발급된 라이선스 티켓이 아닙니다',
};

export function computeDaysRemaining(expiresAtMs: number, nowMs: number): number {
  if (!Number.isFinite(expiresAtMs) || !Number.isFinite(nowMs)) return -1;
  const diff = expiresAtMs - nowMs;
  return diff >= 0 ? Math.ceil(diff / DAY_MS) : Math.floor(diff / DAY_MS);
}

export function formatDDayLabel(daysRemaining: number): string {
  if (daysRemaining > 0) return `D-${daysRemaining}`;
  if (daysRemaining === 0) return 'D-0';
  return `D+${Math.abs(daysRemaining)}`;
}

export function computeAlertStage(daysRemaining: number, readOnly: boolean): LicenseAlertStage {
  if (readOnly || daysRemaining < 0) return 'EXPIRED';
  if (daysRemaining <= 1) return '1D';
  if (daysRemaining <= 7) return '7D';
  if (daysRemaining <= 30) return '30D';
  return 'NONE';
}

async function getLicensePublicKey(alg: string): Promise<jose.KeyLike> {
  const rawPem = process.env.LICENSE_PUBLIC_KEY_PEM;
  if (!rawPem) throw new LicenseClientError('LICENSE_PUBLIC_KEY_MISSING', 503, '라이선스 공개키가 설정되지 않았습니다');
  const pem = rawPem.replace(/\\n/g, '\n');
  const cacheKey = `${alg}:${pem}`;
  const cached = keyCache.get(cacheKey);
  if (cached) return cached;
  const imported = await jose.importSPKI(pem, alg);
  keyCache.set(cacheKey, imported);
  return imported;
}

export async function verifyOfflineTicketToken(token: string, nowMs = Date.now()): Promise<VerifiedOfflineTicket> {
  try {
    const header = jose.decodeProtectedHeader(token);
    const alg = typeof header.alg === 'string' ? header.alg : '';
    if (!ALLOWED_ALGS.has(alg)) throw new LicenseClientError('INVALID_TOKEN', 401, PUBLIC_MESSAGES.INVALID_TOKEN);
    const key = await getLicensePublicKey(alg);
    const { payload } = await jose.jwtVerify(token, key, {
      algorithms: [alg],
      issuer: process.env.LICENSE_JWT_ISSUER || 'cobil-license-server',
      audience: process.env.LICENSE_JWT_AUD || 'cobil-desktop',
      currentDate: new Date(nowMs),
      requiredClaims: ['exp', 'sub', 'iss', 'aud'],
    });
    if (
      typeof payload.sub !== 'string' || typeof payload.session_version !== 'number' ||
      typeof payload.device_fingerprint !== 'string' || typeof payload.license_expires_at !== 'string' ||
      (payload.plan !== 'TRIAL_14D' && payload.plan !== 'LICENSE_3Y')
    ) { throw new LicenseClientError('INVALID_TOKEN', 401, PUBLIC_MESSAGES.INVALID_TOKEN); }
    if (typeof payload.iat === 'number' && payload.iat * 1000 - nowMs > 300_000) throw new LicenseClientError('CLOCK_ROLLBACK', 403, 'PC 시간이 올바르지 않습니다. 시스템 날짜와 시간을 확인해 주세요');
    return {
      sub: payload.sub, session_version: payload.session_version, device_fingerprint: payload.device_fingerprint,
      license_expires_at: payload.license_expires_at, plan: payload.plan,
      sales_channel: typeof payload.sales_channel === 'string' ? payload.sales_channel : null,
      exp: payload.exp ?? 0, iat: payload.iat ?? 0,
    };
  } catch (err) {
    if (err instanceof LicenseClientError) throw err;
    throw new LicenseClientError('OFFLINE_TICKET_EXPIRED', 401, '오프라인 라이선스 티켓이 만료되었거나 유효하지 않습니다');
  }
}

export async function getLicenseStatus(params: {
  ticket?: string; deviceFingerprint?: string; nowMs?: number; fetchImpl?: typeof fetch;
}): Promise<LicenseStatusResult> {
  const nowMs = params.nowMs ?? Date.now();
  if (!params.ticket) {
    return { active: false, valid: false, source: 'UNREGISTERED', daysRemaining: 0, dDayLabel: 'D-0', readOnly: true, alertStage: 'NONE' };
  }
  const serverUrl = process.env.LICENSE_SERVER_URL?.replace(/\/+$/, '');
  const doFetch = params.fetchImpl ?? fetch;
  if (serverUrl) {
    try {
      const res = await doFetch(`${serverUrl}/api/v1/auth/verify`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ token: params.ticket, deviceFingerprint: params.deviceFingerprint }),
        signal: AbortSignal.timeout(3000),
      });
      const json = (await res.json().catch(() => null)) as Record<string, any> | null;
      if (res.ok && json?.ok && json.data) {
        const r = json.data.licenseExpiresAt;
        const expMs = typeof r === 'number' || /^\d+$/.test(String(r ?? '')) ? Number(r) : Date.parse(String(r ?? ''));
        if (!Number.isFinite(expMs)) throw new LicenseClientError('INVALID_TOKEN', 502, PUBLIC_MESSAGES.INVALID_TOKEN);
        const daysRemaining = computeDaysRemaining(expMs, nowMs), readOnly = expMs <= nowMs;
        return {
          active: !readOnly, valid: true, source: 'ONLINE',
          user_id: typeof json.data['userId'] === 'string' ? json.data['userId'] : undefined,
          plan: json.data.plan, salesChannel: json.data.salesChannel ?? null,
          licenseExpiresAt: new Date(expMs).toISOString(),
          daysRemaining, dDayLabel: formatDDayLabel(daysRemaining), readOnly, alertStage: computeAlertStage(daysRemaining, readOnly),
        };
      }
      const code = String(json?.error?.code ?? '');
      const reason = String(json?.error?.details?.reason ?? '');
      if (code === 'SESSION_KICKED_BY_NEW_DEVICE') throw new LicenseClientError(code, 401, PUBLIC_MESSAGES[code]);
      if (code === 'LICENSE_SUSPENDED' || (code === 'LICENSE_INACTIVE' && reason === 'suspended')) throw new LicenseClientError('LICENSE_SUSPENDED', 403, PUBLIC_MESSAGES.LICENSE_SUSPENDED);
      if (code === 'LICENSE_EXPIRED' || (code === 'LICENSE_INACTIVE' && reason === 'expired')) {
        const days = Number(json?.error?.details?.daysRemaining ?? -1);
        return { active: false, valid: false, source: 'ONLINE', daysRemaining: days, dDayLabel: formatDDayLabel(days), readOnly: true, alertStage: 'EXPIRED' };
      }
      if (res.status === 401) throw new LicenseClientError('INVALID_TOKEN', 401, PUBLIC_MESSAGES.INVALID_TOKEN);
      if (res.status >= 400 && res.status < 500) {
        throw new LicenseClientError(code || 'LICENSE_REJECTED', res.status, PUBLIC_MESSAGES[code] ?? '라이선스 서버가 요청을 거절했습니다');
      }
    } catch (err) {
      if (err instanceof LicenseClientError) throw err;
    }
  }
  const claims = await verifyOfflineTicketToken(params.ticket, nowMs);
  if (params.deviceFingerprint && claims.device_fingerprint !== params.deviceFingerprint) throw new LicenseClientError('DEVICE_MISMATCH', 403, '이 PC 에서 발급된 라이선스 티켓이 아닙니다');
  const licExpMs = Date.parse(claims.license_expires_at);
  const readOnly = Number.isNaN(licExpMs) || licExpMs <= nowMs;
  const daysRemaining = Number.isNaN(licExpMs) ? -1 : computeDaysRemaining(licExpMs, nowMs);
  return {
    active: !readOnly, valid: true, source: 'OFFLINE_TICKET', user_id: claims.sub, plan: claims.plan,
    salesChannel: claims.sales_channel, licenseExpiresAt: claims.license_expires_at,
    offlineGraceUntil: new Date(claims.exp * 1000).toISOString(),
    daysRemaining, dDayLabel: formatDDayLabel(daysRemaining), readOnly, alertStage: computeAlertStage(daysRemaining, readOnly),
  };
}

export async function postLicenseServer<T>(path: string, body: Record<string, unknown>, fetchImpl: typeof fetch = fetch): Promise<T> {
  const serverUrl = process.env.LICENSE_SERVER_URL?.replace(/\/+$/, '');
  if (!serverUrl) throw new LicenseClientError('LICENSE_SERVER_UNAVAILABLE', 503, '라이선스 서버 주소가 설정되지 않았습니다');
  let res: Response;
  try {
    res = await fetchImpl(`${serverUrl}${path}`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(5000),
    });
  } catch {
    throw new LicenseClientError('LICENSE_SERVER_UNAVAILABLE', 503, '라이선스 서버에 연결할 수 없습니다');
  }
  const json = (await res.json().catch(() => null)) as Record<string, any> | null;
  if (!res.ok || !json?.ok) {
    const code = String(json?.error?.code ?? 'LICENSE_ACTION_FAILED');
    throw new LicenseClientError(code, res.status >= 400 && res.status < 500 ? res.status : 502, PUBLIC_MESSAGES[code] ?? '라이선스 요청을 처리할 수 없습니다');
  }
  return json.data as T;
}

export const activateLicenseCode = (input: { user_id: string; code: string; companyHint?: string; deviceFingerprint?: string }, f?: typeof fetch) =>
  postLicenseServer('/api/v1/license/activate', { ['userId']: input.user_id, code: input.code, companyHint: input.companyHint, deviceFingerprint: input.deviceFingerprint }, f);
export const startLicenseTrial = (input: { user_id: string; companyHint?: string; deviceFingerprint?: string }, f?: typeof fetch) =>
  postLicenseServer('/api/v1/license/trial', { ['userId']: input.user_id, companyHint: input.companyHint, deviceFingerprint: input.deviceFingerprint }, f);
export const transferLicenseSeat = (input: { token: string; fromUserId: string; toUserId: string; reason: string }, f?: typeof fetch) =>
  postLicenseServer('/api/v1/license/transfer-seat', input, f);
