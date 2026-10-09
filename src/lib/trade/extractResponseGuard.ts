/**
 * AI Extract Response Guard
 * Pure function: Defends against prompt injection, malformed/oversized JSON, deep nesting, and tag injection.
 */

export interface ResponseGuardSchema {
  allowedFields: string[];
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

const MAX_BYTES = 256 * 1024; // 256KB UTF-8 bytes

function sanitizeText(s: string): string {
  const noControls = s.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  const noScripts = noControls.replace(/<script\b[^>]*>[\s\S]*?(?:<\/script>|$)/gi, '');
  return noScripts.replace(/<[^>]*($|>)/g, '').trim();
}


function checkDepthIterative(root: unknown): number {
  if (root === null || typeof root !== 'object') return 1;
  const stack: Array<{ node: unknown; depth: number }> = [{ node: root, depth: 1 }];
  let maxDepth = 1;
  while (stack.length > 0) {
    const item = stack.pop()!;
    if (item.depth > maxDepth) maxDepth = item.depth;
    if (maxDepth > 4) return maxDepth;

    const val = item.node;
    if (val !== null && typeof val === 'object') {
      if (Array.isArray(val)) {
        for (let i = 0; i < val.length; i++) {
          const child = val[i];
          if (child !== null && typeof child === 'object') {
            stack.push({ node: child, depth: item.depth + 1 });
          }
        }
      } else {
        for (const child of Object.values(val as Record<string, unknown>)) {
          if (child !== null && typeof child === 'object') {
            stack.push({ node: child, depth: item.depth + 1 });
          }
        }
      }
    }
  }
  return maxDepth;
}

function sanitizeValue(val: unknown): unknown {
  if (typeof val === 'string') {
    if (val.length > 500) throw new Error('VALUE_TOO_LONG');
    return sanitizeText(val);
  }
  if (Array.isArray(val)) {
    return val.map(sanitizeValue);
  }
  if (val !== null && typeof val === 'object') {
    const res: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (k === 'status' || k === 'source') continue;
      res[k] = sanitizeValue(v);
    }
    return res;
  }
  return val;
}

export function guardExtractResponse(
  raw: unknown,
  schema: ResponseGuardSchema
): GuardResult {
  if (!schema || !Array.isArray(schema.allowedFields)) {
    return { ok: false, error: 'EXTRACT_FAILED', reason: 'SCHEMA_REQUIRED' };
  }

  let byteLength = 0;
  let parsed: unknown = raw;

  if (typeof raw === 'string') {
    byteLength = Buffer.byteLength(raw, 'utf8');
    if (byteLength > MAX_BYTES) {
      return { ok: false, error: 'EXTRACT_FAILED', reason: 'PAYLOAD_TOO_LARGE' };
    }
    try {
      parsed = JSON.parse(raw);
    } catch {
      return { ok: false, error: 'EXTRACT_FAILED', reason: 'MALFORMED_JSON' };
    }
  } else if (raw !== undefined) {
    try {
      const str = JSON.stringify(raw);
      byteLength = Buffer.byteLength(str ?? '', 'utf8');
    } catch {
      return { ok: false, error: 'EXTRACT_FAILED', reason: 'MALFORMED_JSON' };
    }
    if (byteLength > MAX_BYTES) {
      return { ok: false, error: 'EXTRACT_FAILED', reason: 'PAYLOAD_TOO_LARGE' };
    }
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'EXTRACT_FAILED', reason: 'INVALID_ROOT_OBJECT' };
  }

  if (checkDepthIterative(parsed) > 4) {
    return { ok: false, error: 'EXTRACT_FAILED', reason: 'DEPTH_LIMIT_EXCEEDED' };
  }

  const root = parsed as Record<string, unknown>;
  const rawFields = (root.fields && typeof root.fields === 'object' && !Array.isArray(root.fields))
    ? (root.fields as Record<string, unknown>)
    : root;

  const allowedSet = new Set(schema.allowedFields);
  const sanitizedFields: Record<string, { value: unknown; evidence_text?: string; page?: number }> = {};

  for (const [k, v] of Object.entries(rawFields)) {
    if (k === 'status' || k === 'source' || k === 'page_count' || k === 'model_version' || k === 'fields') continue;

    if (!allowedSet.has(k)) {
      return { ok: false, error: 'EXTRACT_FAILED', reason: `UNKNOWN_KEY_${k}` };
    }

    let fieldVal: unknown;
    let evidenceText: string | undefined;
    let pageNum: number | undefined;

    if (v !== null && typeof v === 'object' && !Array.isArray(v) && 'value' in v) {
      const fObj = v as { value: unknown; evidence_text?: unknown; page?: unknown };
      fieldVal = fObj.value;
      if (typeof fObj.evidence_text === 'string') {
        if (fObj.evidence_text.length > 120) {
          return { ok: false, error: 'EXTRACT_FAILED', reason: 'EVIDENCE_TOO_LONG' };
        }
        evidenceText = sanitizeText(fObj.evidence_text);
      }
      if (typeof fObj.page === 'number') pageNum = fObj.page;
    } else {
      fieldVal = v;
    }

    if (k === 'lines' && Array.isArray(fieldVal) && fieldVal.length > 100) {
      return { ok: false, error: 'EXTRACT_FAILED', reason: 'LINES_LIMIT_EXCEEDED' };
    }

    try {
      sanitizedFields[k] = {
        value: sanitizeValue(fieldVal),
        evidence_text: evidenceText,
        page: pageNum,
      };
    } catch (e: unknown) {
      const msg = (e && typeof e === 'object' && 'message' in e) ? String((e as { message: unknown }).message) : 'INVALID_VALUE';
      return { ok: false, error: 'EXTRACT_FAILED', reason: msg };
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
