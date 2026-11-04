import type { ProviderFail } from './provider';
import { failOf } from './provider';
import {
  HOMETAX_POPBILL_HOSTS,
  HOMETAX_SERVICE_ID,
  HOMETAX_TOKEN_SCOPE,
} from './hometaxPopbillSpec';
import { utcIsoSeconds } from './popbillTransport';

export type HometaxFetch = (url: string, init?: RequestInit) => Promise<Response>;

export interface HometaxTransportResult {
  kind: 'ok' | 'vendor' | 'fail';
  httpStatus?: number;
  code?: number;
  body?: any;
  fail?: ProviderFail;
}

export interface HometaxPopbillTransport {
  call(args: {
    corpNum: string;
    method: 'GET' | 'POST';
    path: string;
    body?: string | null;
    timeoutMs?: number;
  }): Promise<HometaxTransportResult>;
}

function base64ToUint8(b64: string): Uint8Array | null {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(b64) || b64.length % 4 !== 0) return null;
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

function scrubSecrets(raw: unknown, secrets: string[]): string {
  if (typeof raw !== 'string') return '';
  let s = raw.replace(/[\u0000-\u001f\u007f]/g, '');
  for (const sec of secrets) {
    if (sec && sec.length >= 4) s = s.split(sec).join('***');
  }
  return s.slice(0, 100);
}

export function createHometaxPopbillTransport(options: {
  fetch: HometaxFetch;
  nowMs?: () => number;
  env: 'test' | 'live';
  linkId: string;
  secretKey: string;
}): HometaxPopbillTransport {
  const nowMs = options.nowMs ?? (() => Date.now());
  const tokenCache = new Map<string, { token: string; expMs: number }>();
  const serviceId = options.env === 'live' ? HOMETAX_SERVICE_ID.LIVE : HOMETAX_SERVICE_ID.TEST;
  const apiHost = options.env === 'live' ? HOMETAX_POPBILL_HOSTS.API_LIVE : HOMETAX_POPBILL_HOSTS.API_TEST;

  async function issueToken(corpNum: string): Promise<string> {
    const cached = tokenCache.get(corpNum);
    if (cached && cached.expMs - nowMs() > 60000) return cached.token;

    const keyBytes = base64ToUint8(options.secretKey);
    if (!keyBytes) throw failOf('PROVIDER_AUTH', false, '인증키 형식이 올바르지 않습니다');

    const xDate = utcIsoSeconds(nowMs());
    const bodyStr = JSON.stringify({ access_id: corpNum, scope: HOMETAX_TOKEN_SCOPE });
    const digestBuf = await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(bodyStr));
    const bodyDigest = btoa(String.fromCharCode(...new Uint8Array(digestBuf)));
    const stringToSign = ['POST', bodyDigest, xDate, '*', '2.0', `/${serviceId}/Token`].join('\n');
    const rawBuf = keyBytes.buffer.slice(keyBytes.byteOffset, keyBytes.byteOffset + keyBytes.byteLength) as ArrayBuffer;
    const hmacKey = await globalThis.crypto.subtle.importKey('raw', rawBuf, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    const sigBuf = await globalThis.crypto.subtle.sign('HMAC', hmacKey, new TextEncoder().encode(stringToSign));
    const signature = btoa(String.fromCharCode(...new Uint8Array(sigBuf)));

    const res = await options.fetch(`${HOMETAX_POPBILL_HOSTS.AUTH}/${serviceId}/Token`, {
      method: 'POST',
      headers: {
        Authorization: `LINKHUB ${options.linkId} ${signature}`,
        'Content-Type': 'application/json',
        'X-LH-Version': '2.0',
        'X-LH-Date': xDate,
        'X-LH-Forwarded': '*',
      },
      body: bodyStr,
    });

    const parsed: any = await res.json().catch(() => null);
    if (res.status === 200 && parsed?.session_token) {
      const expMs = Date.parse(parsed.expiration);
      const safeExp = !Number.isNaN(expMs) ? expMs : nowMs() + 3600000;
      tokenCache.set(corpNum, { token: parsed.session_token, expMs: safeExp });
      return parsed.session_token;
    }

    throw failOf('TOKEN_UNAVAILABLE', true, scrubSecrets(parsed?.message, [options.secretKey, options.linkId]) || '토큰 발급 실패');
  }

  return {
    async call(args): Promise<HometaxTransportResult> {
      let sessionToken = '';
      try {
        sessionToken = await issueToken(args.corpNum);
      } catch (err: unknown) {
        return { kind: 'fail', fail: err as ProviderFail };
      }

      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), args.timeoutMs || 15000);
      try {
        const res = await options.fetch(`${apiHost}${args.path}`, {
          method: args.method,
          headers: {
            Authorization: `Bearer ${sessionToken}`,
            'Content-Type': 'application/json;charset=utf-8',
          },
          body: args.body,
          signal: ctrl.signal,
        });

        const parsed: any = await res.json().catch(() => null);
        if (res.status === 200) {
          if (parsed && typeof parsed.code === 'number' && parsed.code < 0) {
            return { kind: 'vendor', httpStatus: 200, code: parsed.code, body: parsed };
          }
          return { kind: 'ok', httpStatus: 200, body: parsed };
        }

        if (parsed && typeof parsed.code === 'number') {
          return { kind: 'vendor', httpStatus: res.status, code: parsed.code, body: parsed };
        }
        return { kind: 'fail', httpStatus: res.status, fail: failOf('BAD_RESPONSE', true, '응답을 분석할 수 없습니다') };
      } catch {
        return { kind: 'fail', fail: failOf('PROVIDER_UNAVAILABLE', true, '서비스에 일시적으로 연결할 수 없습니다') };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
