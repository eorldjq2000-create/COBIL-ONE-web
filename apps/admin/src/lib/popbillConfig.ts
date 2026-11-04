export const POPBILL_FIELDS = {
  linkId: 'popbill_id',
  secretEnc: 'popbill_auth_key_enc',
  keyVersion: 'popbill_key_version',
  mode: 'popbill_mode',
  tokenHash: 'popbill_webhook_token_hash',
  webhookEnabled: 'popbill_webhook_enabled',
  legacySecret: 'popbill_auth_key',
} as const;

export const GLOBAL_APIS = {
  collection: 'system_config',
  doc: 'global_apis',
} as const;

export const WEBHOOK_GATE_RESULT: 'SIGNATURE' | 'IP' | 'NONE' = 'NONE';

export function isPopbillFieldName(name: unknown): boolean {
  if (typeof name !== 'string') return false;
  return name.trim().toLowerCase().startsWith('popbill_');
}

export function findPopbillFields(
  payload: Record<string, unknown>,
  clearFields: string[]
): string[] {
  const result = new Set<string>();
  if (payload && typeof payload === 'object') {
    for (const key of Object.keys(payload)) {
      if (key === 'docId' || key === 'clearFields') continue;
      if (isPopbillFieldName(key)) {
        result.add(key);
      }
    }
  }
  if (Array.isArray(clearFields)) {
    for (const field of clearFields) {
      if (isPopbillFieldName(field)) {
        result.add(field);
      }
    }
  }
  return Array.from(result);
}

export type CredentialsBodyValidationResult =
  | {
      ok: true;
      data: {
        link_id?: string;
        secret_key?: string;
        mode?: 'test' | 'live';
        confirm_live: boolean;
      };
    }
  | { ok: false };

export function validateCredentialsBody(body: unknown): CredentialsBodyValidationResult {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return { ok: false };
  }
  const obj = body as Record<string, unknown>;
  const allowedKeys = new Set(['link_id', 'secret_key', 'mode', 'confirm_live']);
  const keys = Object.keys(obj);
  for (const k of keys) {
    if (!allowedKeys.has(k)) {
      return { ok: false };
    }
  }

  let hasOne = false;
  let link_id: string | undefined;
  let secret_key: string | undefined;
  let mode: 'test' | 'live' | undefined;
  let confirm_live = false;

  if ('link_id' in obj) {
    if (typeof obj.link_id !== 'string') return { ok: false };
    const trimmed = obj.link_id.trim();
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(trimmed)) return { ok: false };
    link_id = trimmed;
    hasOne = true;
  }

  if ('secret_key' in obj) {
    if (typeof obj.secret_key !== 'string') return { ok: false };
    const trimmed = obj.secret_key.trim();
    if (!/^[\x21-\x7E]{16,128}$/.test(trimmed)) return { ok: false };
    secret_key = trimmed;
    hasOne = true;
  }

  if ('mode' in obj) {
    if (obj.mode !== 'test' && obj.mode !== 'live') return { ok: false };
    mode = obj.mode;
    hasOne = true;
  }

  if ('confirm_live' in obj) {
    if (typeof obj.confirm_live !== 'boolean') return { ok: false };
    confirm_live = obj.confirm_live;
  }

  if (!hasOne) return { ok: false };

  const data: {
    link_id?: string;
    secret_key?: string;
    mode?: 'test' | 'live';
    confirm_live: boolean;
  } = { confirm_live };
  if (link_id !== undefined) data.link_id = link_id;
  if (secret_key !== undefined) data.secret_key = secret_key;
  if (mode !== undefined) data.mode = mode;

  return { ok: true, data };
}

export function needsStepUp(data: {
  link_id?: string;
  secret_key?: string;
  mode?: 'test' | 'live';
}): boolean {
  return (
    data.link_id !== undefined ||
    data.secret_key !== undefined ||
    data.mode !== undefined
  );
}

export function checkLiveTransition(
  data: { mode?: 'test' | 'live'; link_id?: string; secret_key?: string; confirm_live?: boolean },
  current: Record<string, unknown>
): null | 'LIVE_CONFIRM_REQUIRED' | 'LIVE_REQUIRES_KEYS' {
  if (data.mode !== 'live') return null;
  if (data.confirm_live !== true) return 'LIVE_CONFIRM_REQUIRED';

  const hasLinkId =
    (typeof data.link_id === 'string' && data.link_id.length > 0) ||
    (typeof current?.popbill_id === 'string' && current.popbill_id.trim().length > 0);

  const hasSecret =
    (typeof data.secret_key === 'string' && data.secret_key.length > 0) ||
    (typeof current?.popbill_auth_key_enc === 'string' && current.popbill_auth_key_enc.trim().length > 0);

  if (!hasLinkId || !hasSecret) {
    return 'LIVE_REQUIRES_KEYS';
  }
  return null;
}

export function normalizeMode(v: unknown): 'test' | 'live' {
  return v === 'live' ? 'live' : 'test';
}

export function toStatusView(doc: Record<string, unknown> | undefined): {
  has_link_id: boolean;
  has_secret: boolean;
  mode: 'test' | 'live';
  webhook_enabled: boolean;
} {
  const has_link_id =
    typeof doc?.popbill_id === 'string' && doc.popbill_id.trim().length > 0;
  const has_secret =
    typeof doc?.popbill_auth_key_enc === 'string' && doc.popbill_auth_key_enc.trim().length > 0;
  const mode = normalizeMode(doc?.popbill_mode);
  const webhook_enabled = doc?.popbill_webhook_enabled === true;

  return {
    has_link_id,
    has_secret,
    mode,
    webhook_enabled,
  };
}
