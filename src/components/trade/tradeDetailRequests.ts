export function buildGetDocRequest(id: string) {
  return { url: `/api/trade/documents/${encodeURIComponent(id)}`, init: { method: 'GET' as const } };
}

export function buildFileUrlRequest(id: string, n: number) {
  return { url: `/api/trade/documents/${encodeURIComponent(id)}/file/${encodeURIComponent(String(n))}`, init: { method: 'GET' as const } };
}

export function buildPatchFieldsRequest(id: string, body: string) {
  return { url: `/api/trade/documents/${encodeURIComponent(id)}/fields`, init: { method: 'PATCH' as const, headers: { 'Content-Type': 'application/json' }, body } };
}

export function buildConfirmRequest(id: string, opts: {
  rev: number; presentationDate?: string | null; docRefs?: Array<{ id: string; rev: number; [k: string]: unknown }> | null;
}) {
  const payload: Record<string, unknown> = { rev: opts.rev };
  if (opts.presentationDate) payload.presentation_date = opts.presentationDate;
  if (opts.docRefs && opts.docRefs.length > 0) {
    payload.doc_refs = opts.docRefs.map((r) => ({ id: r.id, rev: r.rev }));
  }
  return {
    url: `/api/trade/documents/${encodeURIComponent(id)}/confirm`,
    init: { method: 'POST' as const, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
  };
}

export function buildDeleteRequest(id: string) {
  return { url: `/api/trade/documents/${encodeURIComponent(id)}`, init: { method: 'DELETE' as const } };
}

export function buildVoidRequest(id: string, reason: string) {
  return { url: `/api/trade/documents/${encodeURIComponent(id)}/void`, init: { method: 'POST' as const, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) } };
}

export function buildLcCheckRequest(id: string, opts: {
  lcId: string; presentationDate?: string | null; includeDocIds?: string[] | null;
}) {
  const payload: Record<string, unknown> = { lc_id: opts.lcId };
  if (opts.presentationDate) payload.presentation_date = opts.presentationDate;
  if (opts.includeDocIds !== null && opts.includeDocIds !== undefined) {
    payload.include_doc_ids = opts.includeDocIds;
  }
  return {
    url: `/api/trade/documents/${encodeURIComponent(id)}/lc-check`,
    init: { method: 'POST' as const, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
  };
}

export function buildLcCheckSaveRequest(id: string, opts: {
  lcId: string; presentationDate?: string | null; includeDocIds?: string[] | null;
  docRev: number; expectedLcRev: number; requestId: string;
}) {
  const payload: Record<string, unknown> = {
    lc_id: opts.lcId, doc_rev: opts.docRev, expected_lc_rev: opts.expectedLcRev, request_id: opts.requestId,
  };
  if (opts.presentationDate) payload.presentation_date = opts.presentationDate;
  if (opts.includeDocIds !== null && opts.includeDocIds !== undefined) {
    payload.include_doc_ids = opts.includeDocIds;
  }
  return {
    url: `/api/trade/documents/${encodeURIComponent(id)}/lc-check?save=1`,
    init: { method: 'POST' as const, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) },
  };
}

export function buildTrackingRequest(id: string) {
  return { url: `/api/trade/documents/${encodeURIComponent(id)}/tracking`, init: { method: 'GET' as const } };
}

export function buildDocsByLcRequest(lcId: string) {
  return { url: `/api/trade/documents?lc_id=${encodeURIComponent(lcId)}`, init: { method: 'GET' as const } };
}

export function parseFileUrlResponse(json: unknown): { ok: true; url: string; mime: string } | { ok: false } {
  if (!json || typeof json !== 'object') return { ok: false };
  const d = json as Record<string, unknown>;
  if (typeof d.url !== 'string' || !d.url.startsWith('https://') || typeof d.mime !== 'string') return { ok: false };
  return { ok: true, url: d.url, mime: d.mime };
}

export function parseDeleteResponse(json: unknown): boolean {
  return typeof json === 'object' && json !== null && (json as Record<string, unknown>).deleted === true;
}

export function parseVoidResponse(json: unknown): boolean {
  return typeof json === 'object' && json !== null && (json as Record<string, unknown>).status === 'VOID';
}

export function parseTrackingResponse(json: unknown): {
  ok: true; blNumber: string; cargMtNo: string; prcsStts: string; vessel: string | null; carrier: string | null;
} | { ok: false } {
  if (!json || typeof json !== 'object') return { ok: false };
  const d = json as Record<string, unknown>;
  if (typeof d.bl_number !== 'string' || !d.tracking || typeof d.tracking !== 'object') return { ok: false };
  const t = d.tracking as Record<string, unknown>;
  if (typeof t.cargMtNo !== 'string' || typeof t.prcsStts !== 'string') return { ok: false };
  return {
    ok: true,
    blNumber: d.bl_number,
    cargMtNo: t.cargMtNo,
    prcsStts: t.prcsStts,
    vessel: typeof t.vessel === 'string' ? t.vessel : null,
    carrier: typeof t.carrier === 'string' ? t.carrier : null,
  };
}

export function parseDocsByLc(json: unknown): {
  ok: true; docs: Array<{ id: string; docType: string; status: string; keyValue: string }>;
} | { ok: false } {
  if (!json || typeof json !== 'object') return { ok: false };
  const d = json as Record<string, unknown>;
  if (!Array.isArray(d.docs)) return { ok: false };
  const docs: Array<{ id: string; docType: string; status: string; keyValue: string }> = [];
  for (const item of d.docs) {
    if (!item || typeof item !== 'object') return { ok: false };
    const it = item as Record<string, unknown>;
    if (typeof it.id !== 'string' || typeof it.doc_type !== 'string' || typeof it.status !== 'string') return { ok: false };
    docs.push({ id: it.id, docType: it.doc_type, status: it.status, keyValue: String(it.key_value ?? '—') });
  }
  return { ok: true, docs };
}

export function resultLabel(r: string, t: (k: string) => string): string {
  if (r === 'MATCH') return t('일치');
  if (r === 'CANDIDATE') return t('불일치 후보');
  return t('확인 불가');
}

export function lcCountsText(counts: { match: number; candidate: number; unverifiable: number }, t: (k: string) => string): string {
  return t('불일치 후보 {a} · 확인 불가 {b} · 일치 {c}')
    .replace('{a}', String(counts.candidate))
    .replace('{b}', String(counts.unverifiable))
    .replace('{c}', String(counts.match));
}

export function parseLcCheckResponse(json: unknown): {
  ok: true; value: {
    items: Array<{ rule: string; docValue: string; lcValue: string; result: 'MATCH' | 'CANDIDATE' | 'UNVERIFIABLE'; note: string }>;
    counts: { match: number; candidate: number; unverifiable: number };
    usesUnconfirmed: boolean; lcRev: number; docRev: number;
    docRefs: Array<{ id: string; rev: number; docType: string }>;
    presentationDate: string | null;
  };
} | { ok: false } {
  if (!json || typeof json !== 'object') return { ok: false };
  const d = json as Record<string, unknown>;
  if (!Array.isArray(d.items) || !d.counts || typeof d.counts !== 'object') return { ok: false };
  const c = d.counts as Record<string, unknown>;
  if (typeof c.match !== 'number' || typeof c.candidate !== 'number' || typeof c.unverifiable !== 'number') return { ok: false };
  if (typeof d.lc_rev !== 'number' || typeof d.doc_rev !== 'number' || !Array.isArray(d.doc_refs)) return { ok: false };

  const items: Array<{ rule: string; docValue: string; lcValue: string; result: 'MATCH' | 'CANDIDATE' | 'UNVERIFIABLE'; note: string }> = [];
  const validRes = ['MATCH', 'CANDIDATE', 'UNVERIFIABLE'];
  for (const it of d.items) {
    if (!it || typeof it !== 'object') return { ok: false };
    const r = it as Record<string, unknown>;
    if (typeof r.rule !== 'string' || !validRes.includes(r.result as string)) return { ok: false };
    items.push({
      rule: r.rule,
      docValue: r.doc_value === null || r.doc_value === undefined ? '—' : String(r.doc_value),
      lcValue: r.lc_value === null || r.lc_value === undefined ? '—' : String(r.lc_value),
      result: r.result as 'MATCH' | 'CANDIDATE' | 'UNVERIFIABLE',
      note: typeof r.note === 'string' ? r.note : '',
    });
  }
  const docRefs: Array<{ id: string; rev: number; docType: string }> = [];
  for (const ref of d.doc_refs) {
    if (!ref || typeof ref !== 'object') return { ok: false };
    const rf = ref as Record<string, unknown>;
    if (typeof rf.id !== 'string' || typeof rf.rev !== 'number') return { ok: false };
    docRefs.push({ id: rf.id, rev: rf.rev, docType: typeof rf.doc_type === 'string' ? rf.doc_type : '' });
  }

  return {
    ok: true,
    value: {
      items,
      counts: { match: c.match, candidate: c.candidate, unverifiable: c.unverifiable },
      usesUnconfirmed: d.uses_unconfirmed === true,
      lcRev: d.lc_rev,
      docRev: d.doc_rev,
      docRefs,
      presentationDate: typeof d.presentation_date === 'string' ? d.presentation_date : null,
    },
  };
}

export function toConfirmRefs(docRefs: Array<{ id: string; rev: number; [k: string]: unknown }>): Array<{ id: string; rev: number }> {
  return docRefs.map((r) => ({ id: r.id, rev: r.rev }));
}

export function isYmd(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const [y, m, d] = text.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() + 1 === m && date.getUTCDate() === d;
}
