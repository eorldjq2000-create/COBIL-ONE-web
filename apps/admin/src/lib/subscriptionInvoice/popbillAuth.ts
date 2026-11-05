import crypto from 'node:crypto';

export interface LinkhubAuthOptions {
  linkId: string;
  secretKey: string;
  corpNum: string;
  mode: 'test' | 'live';
  fetcher?: typeof fetch;
  nowMs?: () => number;
}

export interface CachedToken {
  token: string;
  expMs: number;
}

const tokenCache = new Map<string, CachedToken>();
const inFlightTokens = new Map<string, Promise<{ token: string; expMs: number }>>();

export function clearTokenCache(): void {
  tokenCache.clear();
  inFlightTokens.clear();
}

/**
 * 팝빌/링크허브 세션 토큰 발급 (고객앱 popbillTransport 호환 규격)
 */
export async function issueLinkhubToken(
  options: LinkhubAuthOptions
): Promise<{ token: string; expMs: number }> {
  const nowMs = options.nowMs ? options.nowMs() : Date.now();
  const cleanCorpNum = options.corpNum.replace(/[^0-9]/g, '');

  if (options.mode === 'test' && !options.fetcher && process.env.NODE_ENV !== 'production') {
    return { token: `TEST_TOKEN_${cleanCorpNum}`, expMs: nowMs + 3600000 };
  }

  let keyBytes: Buffer;
  try {
    keyBytes = Buffer.from(options.secretKey, 'base64');
    if (keyBytes.length === 0) throw new Error('EMPTY_KEY');
  } catch {
    throw new Error('PROVIDER_AUTH: 비밀키가 올바른 base64 형식이 아닙니다.');
  }

  const serviceId = options.mode === 'live' ? 'POPBILL' : 'POPBILL_TEST';
  const now = new Date(nowMs);
  const xDate = now.toISOString().replace(/\.\d{3}Z$/, 'Z');
  const bodyStr = JSON.stringify({ access_id: cleanCorpNum, scope: ['member', '110'] });

  const bodyDigest = crypto.createHash('sha256').update(bodyStr).digest('base64');
  const stringToSign = [
    'POST',
    bodyDigest,
    xDate,
    '*',
    '2.0',
    `/${serviceId}/Token`,
  ].join('\n');

  const signature = crypto.createHmac('sha256', keyBytes).update(stringToSign).digest('base64');
  const fetcher = options.fetcher || fetch;

  const res = await fetcher(`https://auth.linkhub.co.kr/${serviceId}/Token`, {
    method: 'POST',
    headers: {
      'Authorization': `LINKHUB ${options.linkId} ${signature}`,
      'Content-Type': 'application/json',
      'X-LH-Version': '2.0',
      'X-LH-Date': xDate,
      'X-LH-Forwarded': '*',
    },
    body: bodyStr,
  });

  const text = await res.text();
  let parsed: any = null;
  try {
    parsed = JSON.parse(text);
  } catch {
    parsed = null;
  }

  if (res.status === 200 && parsed && typeof parsed.session_token === 'string') {
    const expMs = Date.parse(parsed.expiration);
    return {
      token: parsed.session_token,
      expMs: Number.isNaN(expMs) ? nowMs + 3600000 : expMs,
    };
  }

  const errMsg = parsed?.message || `토큰 발급 실패 (HTTP ${res.status})`;
  throw new Error(`TOKEN_UNAVAILABLE: ${errMsg}`);
}

export async function getPopbillSessionToken(
  options: LinkhubAuthOptions
): Promise<string> {
  const cleanCorpNum = options.corpNum.replace(/[^0-9]/g, '');
  const nowMs = options.nowMs ? options.nowMs() : Date.now();
  const cached = tokenCache.get(cleanCorpNum);

  if (cached && cached.expMs - nowMs > 60000) {
    return cached.token;
  }

  let promise = inFlightTokens.get(cleanCorpNum);
  if (!promise) {
    promise = issueLinkhubToken(options);
    inFlightTokens.set(cleanCorpNum, promise);
  }

  try {
    const result = await promise;
    tokenCache.set(cleanCorpNum, result);
    return result.token;
  } finally {
    inFlightTokens.delete(cleanCorpNum);
  }
}
