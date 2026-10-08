import https from 'node:https';
import { safeLookup } from './ssrfGuard';

export const WEBHOOK_TIMEOUT_MS = 5000;
export const WEBHOOK_USER_AGENT = 'COBIL-ONE-Webhooks/1';
const MAX_PAYLOAD_BYTES = 64 * 1024; // 64KB

export interface WebhookSendResult {
  ok: boolean;
  status: number | null;
  error: string | null;
}

function mapErrorCode(err: any): string {
  if (err?.code === 'SSRF_BLOCKED') {
    return 'SSRF_BLOCKED';
  }
  if (err?.code === 'ENOTFOUND' || err?.code === 'EAI_AGAIN' || err?.code === 'DNS_FAIL') {
    return 'DNS_FAIL';
  }
  if (err?.code === 'ECONNREFUSED') {
    return 'CONN_REFUSED';
  }
  if (err?.code === 'ECONNRESET') {
    return 'CONN_RESET';
  }
  if (
    err?.name === 'TimeoutError' ||
    err?.name === 'AbortError' ||
    err?.code === 'ETIMEDOUT' ||
    err?.code === 'TIMEOUT'
  ) {
    return 'TIMEOUT';
  }
  if (
    typeof err?.code === 'string' &&
    (err.code.startsWith('ERR_TLS_') ||
      err.code.startsWith('ERR_SSL_') ||
      err.code === 'CERT_HAS_EXPIRED' ||
      err.code === 'DEPTH_ZERO_SELF_SIGNED_CERT')
  ) {
    return 'TLS_ERROR';
  }
  return 'NETWORK_ERROR';
}

export function postWebhook(
  url: string,
  body: string,
  headers: Record<string, string>
): Promise<WebhookSendResult> {
  return new Promise((resolve) => {
    try {
      const bodyLength = Buffer.byteLength(body, 'utf8');
      if (bodyLength > MAX_PAYLOAD_BYTES) {
        return resolve({ ok: false, status: null, error: 'PAYLOAD_TOO_LARGE' });
      }

      const reqHeaders: Record<string, string> = {
        ...headers,
        'content-length': String(bodyLength),
      };
      if (!reqHeaders['user-agent']) {
        reqHeaders['user-agent'] = WEBHOOK_USER_AGENT;
      }

      const req = https.request(
        url,
        {
          method: 'POST',
          headers: reqHeaders,
          lookup: safeLookup,
          agent: false,
          timeout: WEBHOOK_TIMEOUT_MS,
          signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
        },
        (res) => {
          res.resume();
          const status = res.statusCode ?? 0;
          if (status >= 200 && status < 300) {
            return resolve({ ok: true, status, error: null });
          }
          if (status >= 300 && status < 400) {
            return resolve({ ok: false, status, error: 'REDIRECT_NOT_ALLOWED' });
          }
          return resolve({ ok: false, status, error: `HTTP_${status}` });
        }
      );

      req.on('error', (err) => {
        resolve({ ok: false, status: null, error: mapErrorCode(err) });
      });

      req.on('timeout', () => {
        req.destroy();
        resolve({ ok: false, status: null, error: 'TIMEOUT' });
      });

      req.write(body);
      req.end();
    } catch (syncErr) {
      resolve({ ok: false, status: null, error: mapErrorCode(syncErr) });
    }
  });
}
