export function buildCreateRequest(body: string, idemKey: string): {
  url: string;
  init: { method: 'POST'; headers: Record<string, string>; body: string };
} {
  return {
    url: '/api/trade/documents',
    init: {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Idempotency-Key': idemKey,
      },
      body,
    },
  };
}

export function buildUploadedRequest(docId: string): { url: string; init: { method: 'POST' } } {
  return {
    url: `/api/trade/documents/${encodeURIComponent(docId)}/uploaded`,
    init: { method: 'POST' },
  };
}

export function buildExtractRequest(docId: string): { url: string; init: { method: 'POST' } } {
  return {
    url: `/api/trade/documents/${encodeURIComponent(docId)}/extract`,
    init: { method: 'POST' },
  };
}

export function buildAdvanceRequest(docId: string): { url: string; init: { method: 'POST' } } {
  return {
    url: `/api/trade/documents/${encodeURIComponent(docId)}/advance`,
    init: { method: 'POST' },
  };
}

export function buildPutRequest(
  url: string,
  headers: Record<string, string>,
  file: Blob
): { url: string; init: { method: 'PUT'; headers: Record<string, string>; body: Blob } } {
  return {
    url,
    init: {
      method: 'PUT',
      headers,
      body: file,
    },
  };
}

export type CreateResponseParsed =
  | { ok: true; docId: string; uploads: { url: string; headers: Record<string, string> }[] | null; replayedStatus: string | null }
  | { ok: false };

export function parseCreateResponse(json: unknown, status: number): CreateResponseParsed {
  if ((status !== 200 && status !== 201) || typeof json !== 'object' || json === null) {
    return { ok: false };
  }
  const obj = json as Record<string, unknown>;
  if (typeof obj.doc_id !== 'string') return { ok: false };

  if (Array.isArray(obj.uploads)) {
    const uploads: { url: string; headers: Record<string, string> }[] = [];
    for (const item of obj.uploads) {
      if (typeof item !== 'object' || item === null) return { ok: false };
      const it = item as Record<string, unknown>;
      if (typeof it.url !== 'string' || typeof it.headers !== 'object' || it.headers === null) {
        return { ok: false };
      }
      uploads.push({ url: it.url, headers: it.headers as Record<string, string> });
    }
    return { ok: true, docId: obj.doc_id, uploads, replayedStatus: null };
  }

  if (!('uploads' in obj) && typeof obj.status === 'string') {
    return { ok: true, docId: obj.doc_id, uploads: null, replayedStatus: obj.status };
  }

  return { ok: false };
}

export type UploadedResponseParsed =
  | { ok: true; pageCount: number; estimatedCoins: number; freeTrialLeft: number }
  | { ok: false };

export function parseUploadedResponse(json: unknown): UploadedResponseParsed {
  if (typeof json !== 'object' || json === null) return { ok: false };
  const obj = json as Record<string, unknown>;
  if (obj.status !== 'UPLOADED') return { ok: false };
  if (typeof obj.page_count !== 'number' || !Number.isFinite(obj.page_count)) return { ok: false };
  if (typeof obj.estimated_coins !== 'number' || !Number.isFinite(obj.estimated_coins)) return { ok: false };
  if (typeof obj.free_trial_left !== 'number' || !Number.isFinite(obj.free_trial_left)) return { ok: false };

  return {
    ok: true,
    pageCount: obj.page_count,
    estimatedCoins: obj.estimated_coins,
    freeTrialLeft: obj.free_trial_left,
  };
}

export type ExtractResponseParsed =
  | { ok: true; outcome: 'EXTRACTED' | 'RETRYING' }
  | { ok: true; outcome: 'FAILED'; code: string | undefined; refunded: boolean }
  | { ok: false };

export function parseExtractResponse(json: unknown): ExtractResponseParsed {
  if (typeof json !== 'object' || json === null) return { ok: false };
  const obj = json as Record<string, unknown>;
  if (obj.status === 'EXTRACTED' || obj.status === 'RETRYING') {
    return { ok: true, outcome: obj.status };
  }
  if (obj.status === 'FAILED') {
    let code: string | undefined;
    if (typeof obj.error === 'object' && obj.error !== null) {
      const err = obj.error as Record<string, unknown>;
      if (typeof err.code === 'string') code = err.code;
    }
    return {
      ok: true,
      outcome: 'FAILED',
      code,
      refunded: obj.refunded === true,
    };
  }
  return { ok: false };
}

export function parseAdvanceResponse(json: unknown): { ok: true } | { ok: false } {
  if (typeof json !== 'object' || json === null) return { ok: false };
  const obj = json as Record<string, unknown>;
  return obj.status === 'EXTRACTED' ? { ok: true } : { ok: false };
}

export function retryAfterSec(headers: { get(name: string): string | null }): number | null {
  const val = headers.get('Retry-After') ?? headers.get('retry-after');
  if (typeof val === 'string' && /^[0-9]{1,4}$/.test(val.trim())) {
    return parseInt(val.trim(), 10);
  }
  return null;
}
