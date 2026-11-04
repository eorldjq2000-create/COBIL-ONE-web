// 팝빌 REST 전송 계층 — Web Crypto + 주입된 fetch
import type { ProviderFail, ProviderUnknown } from './provider';
import { failOf } from './provider';
import { recordIntegrationFailure } from '../../integrations/recordIntegrationFailure';
import { POPBILL_HOSTS, SERVICE_ID, TOKEN_SCOPE, TOKEN_FORWARDED, HEADERS, PATHS, VENDOR_CODE_TABLE } from './popbillSpec';

export type PopbillFetch = (url: string, init?: RequestInit) => Promise<Response>;

export function utcIsoSeconds(ms: number): string {
  const sec = Math.floor(ms / 1000);
  let daySec = sec % 86400;
  if (daySec < 0) daySec += 86400;
  const h = Math.floor(daySec / 3600);
  const m = Math.floor((daySec % 3600) / 60);
  const s = daySec % 60;
  const z = Math.floor(sec / 86400) + 719468;
  const era = Math.floor((z >= 0 ? z : z - 146096) / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const mon = mp < 10 ? mp + 3 : mp - 9;
  const yr = mon <= 2 ? y + 1 : y;
  const pad = (n: number, w = 2) => String(n).padStart(w, '0');
  return `${pad(yr, 4)}-${pad(mon)}-${pad(d)}T${pad(h)}:${pad(m)}:${pad(s)}Z`;
}

function base64ToUint8(b64: string): Uint8Array | null {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length % 4 !== 0) return null;
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch { return null; }
}

function scrubMessage(raw: unknown, secrets: string[]): string {
  if (typeof raw !== 'string') return '';
  let s = raw.replace(/[\u0000-\u001f\u007f]/g, '');
  for (const sec of secrets) {
    if (sec && sec.length >= 4) s = s.split(sec).join('***');
  }
  return s.slice(0, 100);
}

export type TransportResult =
  | { kind: 'ok'; body: Record<string, unknown> }
  | { kind: 'vendor'; httpStatus: number; code: number; message: string }
  | { kind: 'unreadable'; httpStatus: number }
  | { kind: 'fail'; fail: ProviderFail }
  | { kind: 'unknown'; unknown: ProviderUnknown };

export interface PopbillTransport {
  call(args: {
    corpNum: string; kind: 'write' | 'read'; method: 'GET' | 'POST';
    override: string | null; path: string; body: string | null; timeoutMs: number;
  }): Promise<TransportResult>;
}

export function createPopbillTransport(options: {
  fetch: PopbillFetch; nowMs: () => number; env: 'test' | 'live'; linkId: string; secretKey: string;
}): PopbillTransport {
  const tokenCache = new Map<string, { token: string; expMs: number }>();
  const inFlightTokens = new Map<string, Promise<{ token: string; expMs: number }>>();
  const serviceId = options.env === 'live' ? SERVICE_ID.LIVE : SERVICE_ID.TEST;
  const apiHost = options.env === 'live' ? POPBILL_HOSTS.API_LIVE : POPBILL_HOSTS.API_TEST;

  async function issueToken(corpNum: string): Promise<{ token: string; expMs: number }> {
    const keyBytes = base64ToUint8(options.secretKey);
    if (!keyBytes) throw failOf('PROVIDER_AUTH', false, '인증에 실패했습니다');

    const xDate = utcIsoSeconds(options.nowMs());
    const bodyStr = JSON.stringify({ access_id: corpNum, scope: TOKEN_SCOPE });
    const digestBuf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(bodyStr));
    const bodyDigest = btoa(String.fromCharCode(...new Uint8Array(digestBuf)));
    const stringToSign = ['POST', bodyDigest, xDate, TOKEN_FORWARDED, HEADERS.LH_VERSION_VALUE, `/${serviceId}${PATHS.TOKEN_SUFFIX}`].join('\n');
    const rawBuf = keyBytes.buffer.slice(keyBytes.byteOffset, keyBytes.byteOffset + keyBytes.byteLength) as ArrayBuffer;
    const hmacKey = await globalThis.crypto.subtle.importKey('raw', rawBuf, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sigBuf = await globalThis.crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode(stringToSign));
    const signature = btoa(String.fromCharCode(...new Uint8Array(sigBuf)));
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10000);
    try {
      const res = await options.fetch(`${POPBILL_HOSTS.AUTH}/${serviceId}${PATHS.TOKEN_SUFFIX}`, {
        method: 'POST',
        headers: {
          [HEADERS.AUTHORIZATION]: `LINKHUB ${options.linkId} ${signature}`,
          [HEADERS.CONTENT_TYPE]: HEADERS.APPLICATION_JSON,
          [HEADERS.LH_VERSION]: HEADERS.LH_VERSION_VALUE,
          [HEADERS.LH_DATE]: xDate,
          [HEADERS.LH_FORWARDED]: TOKEN_FORWARDED,
        },
        body: bodyStr,
        signal: ctrl.signal,
      });
      const text = await res.text();
      let parsed: any = null;
      try { parsed = JSON.parse(text); } catch { parsed = null; }
      if (res.status === 200 && parsed && typeof parsed.session_token === 'string' && parsed.session_token.length > 0) {
        const expMs = Date.parse(parsed.expiration);
        if (!Number.isNaN(expMs) && expMs > options.nowMs()) return { token: parsed.session_token, expMs };
      }
      if (parsed && typeof parsed.code === 'number' && VENDOR_CODE_TABLE[String(parsed.code)] === 'AUTH') {
        throw failOf('PROVIDER_AUTH', false, scrubMessage(parsed.message, [options.secretKey, options.linkId]));
      }
      throw failOf('TOKEN_UNAVAILABLE', true, scrubMessage(parsed?.message, [options.secretKey, options.linkId]) || '토큰을 발급받을 수 없습니다');
    } catch (err: unknown) {
      if ((err as any)?.code === 'PROVIDER_AUTH' || (err as any)?.code === 'TOKEN_UNAVAILABLE') throw err;
      throw failOf('TOKEN_UNAVAILABLE', true, '토큰 발급 중 연결 오류가 발생했습니다');
    } finally { clearTimeout(timer); }
  }

  async function getSessionToken(corpNum: string): Promise<string> {
    const cached = tokenCache.get(corpNum);
    if (cached && cached.expMs - options.nowMs() > 60000) return cached.token;
    let promise = inFlightTokens.get(corpNum);
    if (!promise) {
      promise = issueToken(corpNum);
      inFlightTokens.set(corpNum, promise);
    }
    try {
      const result = await promise;
      tokenCache.set(corpNum, result);
      return result.token;
    } finally { inFlightTokens.delete(corpNum); }
  }

  return {
    async call(args): Promise<TransportResult> {
      let sessionToken = '';
      try { sessionToken = await getSessionToken(args.corpNum); } catch (err: unknown) { return { kind: 'fail', fail: err as ProviderFail }; }
      const secrets = [options.secretKey, options.linkId, sessionToken];
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), args.timeoutMs);
      const reqHeaders: Record<string, string> = {
        [HEADERS.AUTHORIZATION]: `Bearer ${sessionToken}`,
        [HEADERS.CONTENT_TYPE]: HEADERS.APPLICATION_JSON_UTF8,
      };
      if (args.override) reqHeaders[HEADERS.METHOD_OVERRIDE] = args.override;

      try {
        const res = await options.fetch(`${apiHost}${args.path}`, {
          method: args.method, headers: reqHeaders, body: args.body, signal: ctrl.signal,
        });
        const text = await res.text();
        let parsed: any = null;
        let isObject = false;
        try {
          parsed = JSON.parse(text);
          isObject = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
        } catch { isObject = false; }

        if (res.status === 200) {
          if (isObject) {
            if (typeof parsed.code === 'number' && Number.isInteger(parsed.code)) {
              if (parsed.code === 1) return { kind: 'ok', body: parsed };
              if (!('stateCode' in parsed)) {
                return { kind: 'vendor', httpStatus: 200, code: parsed.code, message: scrubMessage(parsed.message, secrets) };
              }
            }
            if ('stateCode' in parsed) return { kind: 'ok', body: parsed };
            return { kind: 'unreadable', httpStatus: 200 };
          }
          return args.kind === 'write'
            ? { kind: 'unknown', unknown: { ok: 'unknown', code: 'BAD_RESPONSE', message: '응답을 분석할 수 없습니다' } }
            : { kind: 'fail', fail: failOf('BAD_RESPONSE', true, '응답을 분석할 수 없습니다') };
        }

        if (isObject && typeof parsed.code === 'number' && Number.isInteger(parsed.code)) {
          if (parsed.code === -99000026 || VENDOR_CODE_TABLE[String(parsed.code)] === 'AUTH') {
            tokenCache.delete(args.corpNum);
          }
          return { kind: 'vendor', httpStatus: res.status, code: parsed.code, message: scrubMessage(parsed.message, secrets) };
        }
        return { kind: 'unreadable', httpStatus: res.status };
      } catch {
        void recordIntegrationFailure('popbill', 'NETWORK_OR_TIMEOUT', 'popbillTransport');
        return args.kind === 'write'
          ? { kind: 'unknown', unknown: { ok: 'unknown', code: 'NETWORK_OR_TIMEOUT', message: '통신 장애 또는 시간 초과가 발생했습니다' } }
          : { kind: 'fail', fail: failOf('PROVIDER_UNAVAILABLE', true, '서비스에 일시적으로 연결할 수 없습니다') };
      } finally { clearTimeout(timer); }
    },
  };
}
