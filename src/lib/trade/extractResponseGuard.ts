/**
 * AI Extract Response Guard
 * Pure function: Defends against prompt injection, malformed/oversized JSON, deep nesting, and tag injection.
 */

export interface ResponseGuardSchema {
  allowedFields?: string[];
  rejectUnknownKeys?: boolean;
}

export interface GuardResultSuccess {
  ok: true;
  data: {
    fields: Record<string, { value: unknown; evidence_text?: string; page?: number }>;
    page_count?: number;
    model_version?: string;
  };
}

export interface GuardResultFailure {
  ok: false;
  error: 'EXTRACT_FAILED';
  reason: string;
}

export type GuardResult = GuardResultSuccess | GuardResultFailure;

const MAX_BYTES = 300 * 1024; // 300KB
const MAX_DEPTH = 6;

function sanitizeText(s: string): string {
  // 1. Remove control characters (\x00-\x08, \x0B-\x0C, \x0E-\x1F, \x7F)
  const noControls = s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  // 2. Remove script tags and HTML tags completely
  return noControls
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/<[^>]+>/g, '')
    .trim();
}

function sanitizeValue(val: unknown): unknown {
  if (typeof val === 'string') {
    return sanitizeText(val);
  }
  if (Array.isArray(val)) {
    return val.map(sanitizeValue);
  }
  if (val !== null && typeof val === 'object') {
    const res: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      // Disallow model-injected status or source overrides
      if (k === 'status' || k === 'source') continue;
      res[k] = sanitizeValue(v);
    }
    return res;
  }
  return val;
}

function checkDepth(obj: unknown, current = 1): number {
  if (obj === null || typeof obj !== 'object') return current;
  let max = current;
  for (const v of Object.values(obj as Record<string, unknown>)) {
    if (v !== null && typeof v === 'object') {
      const d = checkDepth(v, current + 1);
      if (d > max) max = d;
    }
  }
  return max;
}

export function guardExtractResponse(
  raw: unknown,
  schema: ResponseGuardSchema = {}
): GuardResult {
  let parsed: unknown = raw;

  if (typeof raw === 'string') {
    if (raw.length > MAX_BYTES) {
      return { ok: false, error: 'EXTRACT_FAILED', reason: 'PAYLOAD_TOO_LARGE' };
    }
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'EXTRACT_FAILED', reason: 'MALFORMED_JSON' };
    }
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'EXTRACT_FAILED', reason: 'INVALID_ROOT_OBJECT' };
  }

  // Check nesting depth
  const depth = checkDepth(parsed);
  if (depth >= MAX_DEPTH) {
    return { ok: false, error: 'EXTRACT_FAILED', reason: 'DEPTH_LIMIT_EXCEEDED' };
  }

  const root = parsed as Record<string, unknown>;
  const rawFields = (root.fields && typeof root.fields === 'object' && !Array.isArray(root.fields))
    ? (root.fields as Record<string, unknown>)
    : root;

  const sanitizedFields: Record<string, { value: unknown; evidence_text?: string; page?: number }> = {};
  const allowedSet = schema.allowedFields ? new Set(schema.allowedFields) : null;

  for (const [k, v] of Object.entries(rawFields)) {
    // Ignore model injected status or source
    if (k === 'status' || k === 'source') continue;

    if (allowedSet && !allowedSet.has(k)) {
      if (schema.rejectUnknownKeys) {
        return { ok: false, error: 'EXTRACT_FAILED', reason: `UNKNOWN_KEY_${k}` };
      }
      // Strip unknown key
      continue;
    }

    if (v !== null && typeof v === 'object' && !Array.isArray(v) && 'value' in v) {
      const fieldObj = v as { value: unknown; evidence_text?: unknown; page?: unknown };
      sanitizedFields[k] = {
        value: sanitizeValue(fieldObj.value),
        evidence_text: typeof fieldObj.evidence_text === 'string' ? sanitizeText(fieldObj.evidence_text) : undefined,
        page: typeof fieldObj.page === 'number' ? fieldObj.page : undefined,
      };
    } else {
      sanitizedFields[k] = {
        value: sanitizeValue(v),
      };
    }
  }

  return {
    ok: true,
    data: {
      fields: sanitizedFields,
      page_count: typeof root.page_count === 'number' ? root.page_count : undefined,
      model_version: typeof root.model_version === 'string' ? sanitizeText(root.model_version) : undefined,
    },
  };
}
