import crypto from 'crypto';
import type { CodefEnv } from './codefConfig';

export const CODEF_HOSTS: Record<CodefEnv, string> = {
  sandbox: 'https://sandbox.codef.io',
  demo: 'https://development.codef.io',
  production: 'https://api.codef.io',
};

export const CODEF_OAUTH_URL = 'https://oauth.codef.io/oauth/token';

/**
 * 출처: CODEF 공식 "API 명세서(카드_개인).xlsx" 기관별 개발현황(승인내역 API 페이지 https://developer.codef.io/products/card/common/p/approval 의 파라미터 상세보기 링크)
 * 0302 현대카드는 v1 제외
 */
export const SUPPORTED_CARD_ORGANIZATIONS = [
  '0301', // KB국민
  '0303', // 삼성
  '0304', // NH농협
  '0305', // BC
  '0306', // 신한
  '0307', // 씨티
  '0309', // 우리
  '0311', // 롯데
  '0313', // 하나
  '0315', // 전북
  '0316', // 광주
  '0320', // 수협
  '0321', // 제주
] as const;

export type SupportedCardOrganization = (typeof SUPPORTED_CARD_ORGANIZATIONS)[number];

export const CARD_ORGANIZATION_NAMES: Record<SupportedCardOrganization, string> = {
  '0301': 'KB국민',
  '0303': '삼성',
  '0304': 'NH농협',
  '0305': 'BC',
  '0306': '신한',
  '0307': '씨티',
  '0309': '우리',
  '0311': '롯데',
  '0313': '하나',
  '0315': '전북',
  '0316': '광주',
  '0320': '수협',
  '0321': '제주',
};

export class CodefError extends Error {
  readonly code: string;
  readonly status: number;
  readonly codefCode?: string;
  readonly transactionId?: string;

  constructor(code: string, status: number, message: string, codefCode?: string, transactionId?: string) {
    super(message);
    this.name = 'CodefError';
    this.code = code;
    this.status = status;
    this.codefCode = codefCode;
    this.transactionId = transactionId;
  }
}

const ERROR_MAP: Record<string, { code: string; status: number; text: string }> = {
  'CF-12801': { code: 'CARD_LOGIN_FAILED', status: 400, text: '아이디 또는 비밀번호가 맞지 않습니다. 여러 번 틀리면 카드사 계정이 잠길 수 있습니다.' },
  'CF-12803': { code: 'CARD_LOGIN_FAILED', status: 400, text: '아이디 또는 비밀번호가 맞지 않습니다. 여러 번 틀리면 카드사 계정이 잠길 수 있습니다.' },
  'CF-12861': { code: 'CARD_LOGIN_FAILED', status: 400, text: '아이디 또는 비밀번호가 맞지 않습니다. 여러 번 틀리면 카드사 계정이 잠길 수 있습니다.' },
  'CF-12877': { code: 'CARD_LOGIN_FAILED', status: 400, text: '아이디 또는 비밀번호가 맞지 않습니다. 여러 번 틀리면 카드사 계정이 잠길 수 있습니다.' },
  'CF-12802': { code: 'CARD_ACCOUNT_LOCKED', status: 400, text: '카드사 계정이 잠겼습니다. 카드사 사이트에서 잠금을 푼 뒤 다시 연결해 주세요.' },
  'CF-12856': { code: 'CARD_ACCOUNT_LOCKED', status: 400, text: '카드사 계정이 잠겼습니다. 카드사 사이트에서 잠금을 푼 뒤 다시 연결해 주세요.' },
  'CF-12833': { code: 'CARD_SITE_ACTION_REQUIRED', status: 400, text: '카드사 사이트에서 비밀번호 재설정 또는 본인확인이 필요합니다.' },
  'CF-12855': { code: 'CARD_SITE_ACTION_REQUIRED', status: 400, text: '카드사 사이트에서 비밀번호 재설정 또는 본인확인이 필요합니다.' },
  'CF-04020': { code: 'CODEF_ENCRYPTION_ERROR', status: 500, text: '자동 수집 설정(암호화 키)에 문제가 있습니다. 관리자에게 문의해 주세요.' },
  'CF-00004': { code: 'CODEF_ENV_MISMATCH', status: 500, text: 'CODEF 환경 설정이 일치하지 않습니다. 관리자에게 문의해 주세요.' },
  'CF-00005': { code: 'CODEF_ENV_MISMATCH', status: 500, text: 'CODEF 환경 설정이 일치하지 않습니다. 관리자에게 문의해 주세요.' },
  'CF-00017': { code: 'CODEF_ENV_MISMATCH', status: 500, text: 'CODEF 환경 설정이 일치하지 않습니다. 관리자에게 문의해 주세요.' },
  'CF-00012': { code: 'CODEF_QUOTA', status: 429, text: '오늘 조회 한도를 모두 소진했습니다.' },
  'CF-00006': { code: 'CODEF_QUOTA', status: 429, text: '오늘 조회 한도를 모두 소진했습니다.' },
  'CF-00016': { code: 'SYNC_IN_PROGRESS', status: 409, text: '이미 조회가 진행 중입니다. 잠시 후 다시 시도해 주세요.' },
  'CF-00013': { code: 'CODEF_BLOCKED', status: 503, text: 'CODEF 서비스 접근이 제한되었습니다. 관리자에게 문의해 주세요.' },
  'CF-00019': { code: 'CODEF_BLOCKED', status: 503, text: 'CODEF 서비스 접근이 제한되었습니다. 관리자에게 문의해 주세요.' },
  'CF-13001': { code: 'CARD_QUERY_UNSUPPORTED', status: 400, text: '조회 기간 또는 방식이 카드사에서 지원되지 않습니다.' },
  'CF-13002': { code: 'CARD_QUERY_UNSUPPORTED', status: 400, text: '조회 기간 또는 방식이 카드사에서 지원되지 않습니다.' },
  'CF-13004': { code: 'CARD_QUERY_UNSUPPORTED', status: 400, text: '조회 기간 또는 방식이 카드사에서 지원되지 않습니다.' },
};

export function mapCodefError(codefCode?: string, _rawMessage?: string, transactionId?: string): CodefError {
  const code = (codefCode || '').toUpperCase().trim();
  const mapped = ERROR_MAP[code];
  if (mapped) {
    return new CodefError(mapped.code, mapped.status, mapped.text, code, transactionId);
  }
  return new CodefError('CODEF_UPSTREAM', 502, '카드사 서비스 연결이 지연되고 있습니다. 잠시 후 다시 시도해 주세요.', code, transactionId);
}

export function getCodefHost(env?: CodefEnv): string {
  return (env && CODEF_HOSTS[env]) || CODEF_HOSTS.sandbox;
}

let tokenCache: { env: CodefEnv; clientIdHash: string; token: string; expMs: number } | null = null;
export function resetTokenCache(): void { tokenCache = null; }

export async function getAccessToken(config: { clientId: string; clientSecret: string; env: CodefEnv }, forceRefresh = false): Promise<string> {
  const clientIdHash = crypto.createHash('sha256').update(config.clientId).digest('hex');
  const now = Date.now();
  if (!forceRefresh && tokenCache && tokenCache.env === config.env && tokenCache.clientIdHash === clientIdHash && now < tokenCache.expMs - 3600 * 1000) {
    return tokenCache.token;
  }

  const authHeader = `Basic ${Buffer.from(`${config.clientId}:${config.clientSecret}`).toString('base64')}`;
  let res: Response;
  try {
    res = await fetch(CODEF_OAUTH_URL, {
      method: 'POST',
      headers: { Authorization: authHeader, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'grant_type=client_credentials&scope=read',
    });
  } catch {
    throw new CodefError('CODEF_UPSTREAM', 502, 'CODEF 인증 서버 통신 오류가 발생했습니다.');
  }

  if (!res.ok) throw new CodefError('CODEF_UPSTREAM', 502, 'CODEF 인증 토큰 발급에 실패했습니다.');
  let json: any;
  try { json = await res.json(); } catch { throw new CodefError('CODEF_UPSTREAM', 502, 'CODEF 인증 응답 파싱에 실패했습니다.'); }

  const token = json.access_token;
  if (!token || typeof token !== 'string') throw new CodefError('CODEF_UPSTREAM', 502, '유효하지 않은 CODEF 토큰 응답입니다.');

  let expMs = now + (Number(json.expires_in) || 604800) * 1000;
  try {
    const parts = token.split('.');
    if (parts.length === 3) {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64').toString('utf8'));
      if (typeof payload.exp === 'number') expMs = payload.exp * 1000;
    }
  } catch { /* use expires_in */ }

  tokenCache = { env: config.env, clientIdHash, token, expMs };
  return token;
}

export function rsaEncrypt(plainText: string, publicKeyPemOrDerBase64: string): string {
  let pem = publicKeyPemOrDerBase64.trim();
  if (!pem.startsWith('-----BEGIN')) {
    pem = `-----BEGIN PUBLIC KEY-----\n${pem}\n-----END PUBLIC KEY-----`;
  }
  return crypto.publicEncrypt({ key: pem, padding: crypto.constants.RSA_PKCS1_PADDING }, Buffer.from(plainText, 'utf8')).toString('base64');
}

export function encodeCodefBody(bodyObj: Record<string, any>): string {
  return encodeURIComponent(JSON.stringify(bodyObj));
}

export function decodeCodefResponse(rawText: string): any {
  const trimmed = rawText.trim();
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return JSON.parse(trimmed);
  return JSON.parse(decodeURIComponent(trimmed.replace(/\+/g, '%20')));
}

export async function codefRequest<T = any>(
  endpoint: string,
  payload: Record<string, any>,
  config: { clientId: string; clientSecret: string; env: CodefEnv }
): Promise<{ result: { code: string; message: string; extraMessage?: string; transactionId?: string }; data?: T }> {
  const host = getCodefHost(config.env);
  let token = await getAccessToken(config);
  const bodyStr = encodeCodefBody(payload);

  let res: Response;
  const doFetch = async (t: string) => fetch(`${host}${endpoint}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' },
    body: bodyStr,
  });

  try { res = await doFetch(token); } catch { throw new CodefError('CODEF_UPSTREAM', 502, '카드사 연동 통신 오류가 발생했습니다.'); }

  if (res.status === 401) {
    resetTokenCache();
    token = await getAccessToken(config, true);
    try { res = await doFetch(token); } catch { throw new CodefError('CODEF_UPSTREAM', 502, '카드사 연동 통신 오류가 발생했습니다.'); }
    if (res.status === 401) throw new CodefError('CODEF_UPSTREAM', 502, 'CODEF 인증에 실패했습니다 (401 재시도 실패).');
  }

  let rawText = '';
  try { rawText = await res.text(); } catch { throw new CodefError('CODEF_UPSTREAM', 502, '카드사 응답 읽기에 실패했습니다.'); }

  let parsed: any;
  try { parsed = decodeCodefResponse(rawText); } catch { throw new CodefError('CODEF_UPSTREAM', 502, '카드사 응답 데이터 파싱에 실패했습니다.'); }

  const result = parsed.result || {};
  if (result.code !== 'CF-00000') throw mapCodefError(result.code, result.message, result.transactionId);
  return { result, data: parsed.data };
}
