import { createHash } from 'node:crypto';

export const DOC_AI_KEY_FIELD = 'doc_ai_gemini_key';
export const DOC_AI_PREV_FIELD = 'doc_ai_gemini_key_prev';
export const DOC_AI_KEY_LIMITS = { min: 20, max: 256 } as const;

export function touchesDocAiConfig(
  payload: Record<string, unknown>,
  clearFields: string[] = []
): boolean {
  if (payload && typeof payload === 'object') {
    for (const key of Object.keys(payload)) {
      if (key === 'docId' || key === 'clearFields') continue;
      if (key.startsWith('doc_ai_')) return true;
    }
  }
  if (Array.isArray(clearFields)) {
    for (const field of clearFields) {
      if (typeof field === 'string' && field.startsWith('doc_ai_')) return true;
    }
  }
  return false;
}

export function docAiRouteGuard(
  payload: Record<string, unknown>,
  clearFields: string[],
  isSuperAdmin: boolean
): { status: 403 | 400; message: string } | null {
  if (!touchesDocAiConfig(payload, clearFields)) {
    return null;
  }
  if (!isSuperAdmin) {
    return {
      status: 403,
      message: 'AUTH_FORBIDDEN: Super admin privileges required for document AI configuration.',
    };
  }
  return {
    status: 400,
    message: 'USE_DOC_AI_KEY_ROUTE: Document AI key changes go through /api/admin/doc-ai-key.',
  };
}

export function validateDocAiKey(
  value: unknown
): { ok: true; key: string } | { ok: false; code: 'INVALID_DOC_AI_KEY' } {
  if (typeof value !== 'string') {
    return { ok: false, code: 'INVALID_DOC_AI_KEY' };
  }
  if (value.length < DOC_AI_KEY_LIMITS.min || value.length > DOC_AI_KEY_LIMITS.max) {
    return { ok: false, code: 'INVALID_DOC_AI_KEY' };
  }
  if (/[\s\u0000-\u001F\u007F\u200B-\u200D\uFEFF]/.test(value)) {
    return { ok: false, code: 'INVALID_DOC_AI_KEY' };
  }
  return { ok: true, key: value };
}

export function keyFingerprint(key: string): string {
  return createHash('sha256').update(key).digest('hex').slice(0, 8);
}

function hasValue(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

export function planKeyRotation(
  current: { key?: unknown; prev?: unknown },
  newKey: string
):
  | { action: 'NOOP' }
  | { action: 'CONFLICT' }
  | { action: 'ROTATE'; set: Record<string, string> } {
  const curKey = hasValue(current.key) ? current.key : undefined;
  const prevKey = hasValue(current.prev) ? current.prev : undefined;

  if (!curKey) {
    return {
      action: 'ROTATE',
      set: { [DOC_AI_KEY_FIELD]: newKey },
    };
  }

  if (curKey === newKey) {
    return { action: 'NOOP' };
  }

  if (prevKey) {
    return { action: 'CONFLICT' };
  }

  return {
    action: 'ROTATE',
    set: {
      [DOC_AI_KEY_FIELD]: newKey,
      [DOC_AI_PREV_FIELD]: curKey,
    },
  };
}
