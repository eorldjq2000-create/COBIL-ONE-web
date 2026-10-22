import { describe, it, expect } from 'vitest';
import {
  buildGetDocRequest,
  buildFileUrlRequest,
  buildPatchFieldsRequest,
  buildConfirmRequest,
  buildDeleteRequest,
  buildVoidRequest,
  buildLcCheckRequest,
  buildLcCheckSaveRequest,
  buildTrackingRequest,
  buildDocsByLcRequest,
  parseFileUrlResponse,
  parseDeleteResponse,
  parseVoidResponse,
  parseTrackingResponse,
  parseDocsByLc,
  parseLcCheckResponse,
  toConfirmRefs,
  resultLabel,
  lcCountsText,
  isYmd,
} from './tradeDetailRequests';

describe('tradeDetailRequests', () => {
  it('build*Request 11 types URL, method, query, body format', () => {
    const specialId = '../doc 1/한글';
    const enc = encodeURIComponent(specialId);

    expect(buildGetDocRequest(specialId).url).toBe(`/api/trade/documents/${enc}`);
    expect(buildFileUrlRequest(specialId, 0).url).toBe(`/api/trade/documents/${enc}/file/0`);

    const patch = buildPatchFieldsRequest('d1', '{"rev":1}');
    expect(patch.init.method).toBe('PATCH');
    expect(patch.init.headers).toEqual({ 'Content-Type': 'application/json' });

    const c1 = buildConfirmRequest('d1', { rev: 1 });
    expect(JSON.parse(c1.init.body as string)).toEqual({ rev: 1 });

    const c2 = buildConfirmRequest('d1', {
      rev: 2,
      presentationDate: '2026-10-22',
      docRefs: [{ id: 'ref1', rev: 1, docType: 'INVOICE' as any }],
    });
    expect(JSON.parse(c2.init.body as string)).toEqual({
      rev: 2,
      presentation_date: '2026-10-22',
      doc_refs: [{ id: 'ref1', rev: 1 }],
    });

    expect(buildDeleteRequest('d1').init.method).toBe('DELETE');
    const vReq = buildVoidRequest('d1', '사유');
    expect(JSON.parse(vReq.init.body as string)).toEqual({ reason: '사유' });

    const lcR1 = buildLcCheckRequest('d1', { lcId: 'LC1', presentationDate: null, includeDocIds: null });
    expect(lcR1.url).toBe('/api/trade/documents/d1/lc-check');
    expect(JSON.parse(lcR1.init.body as string)).toEqual({ lc_id: 'LC1' });

    const lcR2 = buildLcCheckRequest('d1', { lcId: 'LC1', presentationDate: '2026-10-22', includeDocIds: [] });
    expect(JSON.parse(lcR2.init.body as string)).toEqual({
      lc_id: 'LC1',
      presentation_date: '2026-10-22',
      include_doc_ids: [],
    });

    const lcSave = buildLcCheckSaveRequest('d1', {
      lcId: 'LC1',
      presentationDate: '2026-10-22',
      includeDocIds: ['d2'],
      docRev: 1,
      expectedLcRev: 2,
      requestId: 'req-1234567890123456',
    });
    expect(lcSave.url).toBe('/api/trade/documents/d1/lc-check?save=1');
    const parsedSave = JSON.parse(lcSave.init.body as string);
    expect(Object.keys(parsedSave).length).toBe(6);

    expect(buildTrackingRequest('d1').url).toBe('/api/trade/documents/d1/tracking');
    expect(buildDocsByLcRequest('LC1').url).toBe('/api/trade/documents?lc_id=LC1');
  });

  it('parse* responses validation', () => {
    expect(parseFileUrlResponse({ url: 'javascript:alert(1)', mime: 'image/png' })).toEqual({ ok: false });
    expect(parseFileUrlResponse({ url: 'http://insecure.com', mime: 'image/png' })).toEqual({ ok: false });
    expect(parseFileUrlResponse({ url: 'https://r2.cloud.com/f.pdf', mime: 'application/pdf' })).toEqual({
      ok: true,
      url: 'https://r2.cloud.com/f.pdf',
      mime: 'application/pdf',
    });

    expect(parseDeleteResponse({ deleted: true })).toBe(true);
    expect(parseDeleteResponse({ deleted: false })).toBe(false);
    expect(parseVoidResponse({ status: 'VOID' })).toBe(true);
    expect(parseVoidResponse({ status: 'EXTRACTED' })).toBe(false);

    const validTracking = { bl_number: 'BL1', tracking: { cargMtNo: 'M1', prcsStts: '통관완료', vessel: 'V1', carrier: 'C1' } };
    expect(parseTrackingResponse(validTracking)).toEqual({
      ok: true,
      blNumber: 'BL1',
      cargMtNo: 'M1',
      prcsStts: '통관완료',
      vessel: 'V1',
      carrier: 'C1',
    });
    expect(parseTrackingResponse({ bl_number: 'BL1' })).toEqual({ ok: false });

    const validDocs = { docs: [{ id: 'd1', doc_type: 'BL', status: 'CONFIRMED', key_value: 'BL1' }] };
    expect(parseDocsByLc(validDocs)).toEqual({
      ok: true,
      docs: [{ id: 'd1', docType: 'BL', status: 'CONFIRMED', keyValue: 'BL1' }],
    });
  });

  it('parseLcCheckResponse, toConfirmRefs, labels', () => {
    const rawLc = {
      items: [
        { rule: 'UCP600', doc_value: 123, lc_value: null, result: 'MATCH', note: 'ok' },
        { rule: 'PORT', doc_value: 'BUSAN', lc_value: 'BUSAN', result: 'CANDIDATE', note: 'cand' },
      ],
      counts: { match: 1, candidate: 1, unverifiable: 0 },
      uses_unconfirmed: true,
      lc_rev: 2,
      doc_rev: 1,
      doc_refs: [{ id: 'ref1', rev: 3, doc_type: 'INVOICE' }],
      presentation_date: '2026-10-22',
    };
    const parsed = parseLcCheckResponse(rawLc);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.value.items[0].docValue).toBe('123');
      expect(parsed.value.items[0].lcValue).toBe('—');
      expect(toConfirmRefs(parsed.value.docRefs)).toEqual([{ id: 'ref1', rev: 3 }]);
    }

    expect(parseLcCheckResponse({ ...rawLc, items: [{ rule: 'R', result: 'UNKNOWN' }] })).toEqual({ ok: false });
    expect(parseLcCheckResponse({ ...rawLc, counts: { match: '1' } })).toEqual({ ok: false });

    const t = (k: string) => k;
    expect(resultLabel('MATCH', t)).toBe('일치');
    expect(resultLabel('CANDIDATE', t)).toBe('불일치 후보');
    expect(resultLabel('UNVERIFIABLE', t)).toBe('확인 불가');
    expect(lcCountsText({ match: 3, candidate: 1, unverifiable: 2 }, t)).toContain('불일치 후보 1');
  });

  it('isYmd date string validation', () => {
    expect(isYmd('2026-02-28')).toBe(true);
    expect(isYmd('2026-02-29')).toBe(false); // 2026 is not leap year
    expect(isYmd('2028-02-29')).toBe(true);  // 2028 is leap year
    expect(isYmd('2026-13-01')).toBe(false);
    expect(isYmd('2026-1-1')).toBe(false);
    expect(isYmd(' 2026-02-28 ')).toBe(false);
    expect(isYmd('2026-00-10')).toBe(false);
  });
});
