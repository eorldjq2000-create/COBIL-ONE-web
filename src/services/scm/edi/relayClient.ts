import net from 'node:net';
import crypto from 'node:crypto';
import { signRelayRequest } from '@/lib/scm/edi/relayHmac';
import { EdiServiceError } from './partnerService';
import { recordIntegrationFailure } from '@/lib/integrations/recordIntegrationFailure';

export interface RelayCallDeps {
  relayUrl: string;
  hmacSecret: string;
  allowedHostsCsv?: string;
  fetchFn?: typeof fetch;
  nowMs?: number;
  nonceFn?: () => string;
  timeoutMs?: number;
}

export type RelayCallResult =
  | { ok: true; json: any }
  | { ok: false; code: 'RELAY_UNREACHABLE' };

export function assertRelayAllowed(urlStr: string, allowedHostsCsv?: string): void {
  if (!urlStr || typeof urlStr !== 'string') {
    throw new EdiServiceError(409, 'RELAY_HOST_NOT_ALLOWED');
  }

  let parsed: URL;
  try {
    parsed = new URL(urlStr);
  } catch {
    throw new EdiServiceError(409, 'RELAY_HOST_NOT_ALLOWED');
  }

  if (parsed.protocol !== 'https:') {
    throw new EdiServiceError(409, 'RELAY_HOST_NOT_ALLOWED');
  }

  const rawHost = parsed.hostname.toLowerCase().replace(/\.+$/, '');
  const strippedHost = rawHost.startsWith('[') && rawHost.endsWith(']') ? rawHost.slice(1, -1) : rawHost;

  if (rawHost.startsWith('[') || net.isIP(strippedHost) !== 0) {
    throw new EdiServiceError(409, 'RELAY_HOST_NOT_ALLOWED');
  }

  if (rawHost === 'localhost' || rawHost.endsWith('.localhost')) {
    throw new EdiServiceError(409, 'RELAY_HOST_NOT_ALLOWED');
  }

  if (!allowedHostsCsv || typeof allowedHostsCsv !== 'string') {
    throw new EdiServiceError(409, 'RELAY_HOST_NOT_ALLOWED');
  }

  const allowed = allowedHostsCsv
    .split(',')
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  if (allowed.length === 0 || (!allowed.includes(rawHost) && !allowed.includes(parsed.host.toLowerCase()))) {
    throw new EdiServiceError(409, 'RELAY_HOST_NOT_ALLOWED');
  }
}

export async function callRelay(
  path: string,
  bodyObj: unknown,
  deps: RelayCallDeps
): Promise<RelayCallResult> {
  assertRelayAllowed(deps.relayUrl, deps.allowedHostsCsv);

  const bodyStr = JSON.stringify(bodyObj);
  const nonce = deps.nonceFn ? deps.nonceFn() : crypto.randomBytes(16).toString('hex');
  const ts = deps.nowMs ?? Date.now();
  const signRes = signRelayRequest(deps.hmacSecret, { timestamp: ts, nonce, body: bodyStr });

  const targetPath = path.startsWith('/') ? path : `/${path}`;
  const targetUrl = `${deps.relayUrl.replace(/\/+$/, '')}${targetPath}`;
  const fetchImpl = deps.fetchFn ?? fetch;
  const timeoutMs = deps.timeoutMs ?? 15000;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Relay-Timestamp': String(ts),
        'X-Relay-Nonce': nonce,
        'X-Relay-Signature': signRes.signature,
      },
      body: bodyStr,
      signal: controller.signal,
    });

    if (!res.ok) { void recordIntegrationFailure('edi', 'RELAY_UNREACHABLE', 'relayClient');
      return { ok: false, code: 'RELAY_UNREACHABLE' };
    }

    const json = await res.json();
    return { ok: true, json };
  } catch { void recordIntegrationFailure('edi', 'RELAY_UNREACHABLE', 'relayClient');
    return { ok: false, code: 'RELAY_UNREACHABLE' };
  } finally {
    clearTimeout(timer);
  }
}
