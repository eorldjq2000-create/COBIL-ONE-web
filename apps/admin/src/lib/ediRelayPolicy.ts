export const EDI_RELAY_FIELDS = [
  'edi_relay_enabled',
  'edi_relay_url',
  'edi_relay_hmac_secret',
] as const;

export type EdiRelayField = (typeof EDI_RELAY_FIELDS)[number];
const EDI_RELAY_SET = new Set<string>(EDI_RELAY_FIELDS);

export function touchesEdiRelay(
  payload?: Record<string, unknown> | null,
  clearFields: string[] = []
): boolean {
  if (clearFields.some((f) => EDI_RELAY_SET.has(f))) return true;
  if (!payload || typeof payload !== 'object') return false;
  return Object.keys(payload).some(
    (k) => k !== 'docId' && k !== 'clearFields' && EDI_RELAY_SET.has(k)
  );
}

export type UrlReason =
  | 'NOT_STRING'
  | 'TOO_LONG'
  | 'PARSE'
  | 'NOT_HTTPS'
  | 'USERINFO'
  | 'QUERY_OR_HASH'
  | 'IP_LITERAL'
  | 'LOCAL_HOST'
  | 'SINGLE_LABEL'
  | 'PRIVATE_SUFFIX';

export function validateEdiRelayUrl(
  value: unknown
):
  | { ok: true; code?: never; reason?: never }
  | { ok: false; code: 'INVALID_EDI_RELAY_URL'; reason: UrlReason } {
  if (typeof value !== 'string') {
    return { ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'NOT_STRING' };
  }
  const s = value.trim();
  if (s.length > 2048) {
    return { ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'TOO_LONG' };
  }
  let parsed: URL;
  try {
    parsed = new URL(s);
  } catch {
    return { ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'PARSE' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'NOT_HTTPS' };
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return { ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'USERINFO' };
  }
  if (parsed.search !== '' || parsed.hash !== '') {
    return { ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'QUERY_OR_HASH' };
  }
  let host = parsed.hostname.toLowerCase();
  if (host.endsWith('.')) {
    host = host.slice(0, -1);
  }
  if (host === '') {
    return { ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'PARSE' };
  }
  if (host.startsWith('[') || /^\d{1,3}(\.\d{1,3}){3}$/.test(host)) {
    return { ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'IP_LITERAL' };
  }
  if (host === 'localhost' || host.endsWith('.localhost')) {
    return { ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'LOCAL_HOST' };
  }
  if (!host.includes('.')) {
    return { ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'SINGLE_LABEL' };
  }
  const privateSuffixes = ['.local', '.internal', '.lan', '.home.arpa'];
  if (privateSuffixes.some((suffix) => host.endsWith(suffix))) {
    return { ok: false, code: 'INVALID_EDI_RELAY_URL', reason: 'PRIVATE_SUFFIX' };
  }
  return { ok: true };
}

function isMaskedValue(val: unknown): boolean {
  return typeof val === 'object' && val !== null && !Array.isArray(val) && (val as any).__masked === true;
}

export function validateEdiRelayConfig(
  payload?: Record<string, unknown> | null
):
  | {
      ok: true;
      code?: never;
      reason?: never;
    }
  | {
      ok: false;
      code: 'INVALID_EDI_RELAY_ENABLED' | 'INVALID_EDI_RELAY_URL' | 'INVALID_EDI_RELAY_SECRET';
      reason?: UrlReason;
    } {
  if (!payload || typeof payload !== 'object') return { ok: true };

  if ('edi_relay_enabled' in payload) {
    if (typeof payload.edi_relay_enabled !== 'boolean') {
      return { ok: false, code: 'INVALID_EDI_RELAY_ENABLED' };
    }
  }

  if ('edi_relay_url' in payload) {
    const val = payload.edi_relay_url;
    const isMasked = isMaskedValue(val);
    const isEmptyStr = typeof val === 'string' && val.trim() === '';
    if (!isMasked && !isEmptyStr) {
      const res = validateEdiRelayUrl(val);
      if (!res.ok) {
        return res;
      }
    }
  }

  if ('edi_relay_hmac_secret' in payload) {
    const val = payload.edi_relay_hmac_secret;
    const isMasked = isMaskedValue(val);
    const isEmptyStr = typeof val === 'string' && val.trim() === '';
    if (!isMasked && !isEmptyStr) {
      if (typeof val !== 'string') {
        return { ok: false, code: 'INVALID_EDI_RELAY_SECRET' };
      }
      const trimmed = val.trim();
      if (trimmed.length < 1 || trimmed.length > 512) {
        return { ok: false, code: 'INVALID_EDI_RELAY_SECRET' };
      }
    }
  }

  return { ok: true };
}
