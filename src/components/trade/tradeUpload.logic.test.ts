import { describe, it, expect } from 'vitest';
import {
  allowedDocTypes,
  defaultDocType,
  canPickLc,
  validateFiles,
  sha256Hex,
  buildCreateBody,
  newIdemKey,
  shouldRenewKey,
  stepLabel,
  estimateText,
  canResumeRead,
} from './tradeUpload.logic';
import {
  buildCreateRequest,
  buildUploadedRequest,
  buildExtractRequest,
  buildAdvanceRequest,
  buildPutRequest,
  parseCreateResponse,
  parseUploadedResponse,
  parseExtractResponse,
  parseAdvanceResponse,
  retryAfterSec,
} from './tradeUploadRequests';

const t = (k: string) => k;

describe('tradeUpload.logic & tradeUploadRequests', () => {
  it('doc type access and picking rules', () => {
    expect(allowedDocTypes({ sw: true, w: true, v: true })).toEqual(['AUTO', 'BL', 'INVOICE', 'PACKING']);
    expect(defaultDocType({ sw: true, w: true, v: true })).toBe('AUTO');
    expect(canPickLc({ sw: true, w: true, v: true })).toBe(true);

    expect(allowedDocTypes({ sw: false, w: true, v: false })).toEqual(['BL', 'PACKING']);
    expect(defaultDocType({ sw: false, w: true, v: false })).toBe('BL');
    expect(canPickLc({ sw: false, w: true, v: false })).toBe(false);

    expect(allowedDocTypes({ sw: false, w: false, v: true })).toEqual([]);
    expect(defaultDocType({ sw: false, w: false, v: true })).toBeNull();
    expect(canPickLc({ sw: false, w: false, v: true })).toBe(false);
  });

  it('validateFiles boundary checks', () => {
    expect(validateFiles([], t)).toEqual({ ok: false, code: 'EMPTY', message: '파일을 선택하세요' });
    const png20 = Array.from({ length: 20 }, (_, i) => ({ name: `f${i}.png`, type: 'image/png', size: 100 }));
    expect(validateFiles(png20, t)).toEqual({ ok: true });
    expect(validateFiles([...png20, { name: 'f21.png', type: 'image/png', size: 100 }], t).code).toBe('TOO_MANY');

    const maxSingle = 20 * 1024 * 1024;
    expect(validateFiles([{ name: 'f.png', type: 'image/png', size: maxSingle }], t).ok).toBe(true);
    expect(validateFiles([{ name: 'f.png', type: 'image/png', size: maxSingle + 1 }], t).code).toBe('FILE_TOO_LARGE');
    expect(validateFiles([{ name: 'f.png', type: 'image/png', size: 0 }], t).code).toBe('FILE_TOO_LARGE');

    expect(validateFiles([
      { name: '1.jpg', type: 'image/jpeg', size: 10_000_000 },
      { name: '2.jpg', type: 'image/jpeg', size: 5_000_000 },
    ], t).ok).toBe(true);
    expect(validateFiles([
      { name: '1.jpg', type: 'image/jpeg', size: 10_000_000 },
      { name: '2.jpg', type: 'image/jpeg', size: 5_000_001 },
    ], t).code).toBe('TOTAL_TOO_LARGE');

    expect(validateFiles([{ name: 'd.pdf', type: 'application/pdf', size: 1000 }], t).ok).toBe(true);
    expect(validateFiles([
      { name: '1.pdf', type: 'application/pdf', size: 100 },
      { name: '2.pdf', type: 'application/pdf', size: 100 },
    ], t).code).toBe('MIXED_PDF');
    expect(validateFiles([
      { name: '1.pdf', type: 'application/pdf', size: 100 },
      { name: '2.png', type: 'image/png', size: 100 },
    ], t).code).toBe('MIXED_PDF');

    // Order test: UNSUPPORTED checked before MIXED_PDF
    expect(validateFiles([
      { name: '1.pdf', type: 'application/pdf', size: 100 },
      { name: '2.gif', type: 'image/gif', size: 100 },
    ], t).code).toBe('UNSUPPORTED');
  });

  it('sha256Hex matches known test vectors', async () => {
    expect(await sha256Hex(new ArrayBuffer(0))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    const enc = new TextEncoder().encode('abc').buffer;
    expect(await sha256Hex(enc)).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('buildCreateBody omits lc_id when null and never includes shipment_id', () => {
    const f = [{ name: '서류"선적🚢.pdf', mime: 'application/pdf', sizeBytes: 500, sha256: 'a'.repeat(64) }];
    const b1 = buildCreateBody({ docType: 'BL', files: f, lcId: null });
    expect(b1).not.toContain('"lc_id"');
    expect(b1).not.toContain('shipment_id');
    const parsed1 = JSON.parse(b1);
    expect(Object.keys(parsed1)).toEqual(['doc_type', 'files']);
    expect(parsed1.files[0].name).toBe('서류"선적🚢.pdf');

    const b2 = buildCreateBody({ docType: 'INVOICE', files: f, lcId: 'lc-123' });
    const parsed2 = JSON.parse(b2);
    expect(Object.keys(parsed2)).toEqual(['doc_type', 'files', 'lc_id']);
    expect(parsed2.lc_id).toBe('lc-123');
  });

  it('newIdemKey and shouldRenewKey semantics', () => {
    const k1 = newIdemKey();
    const k2 = newIdemKey();
    expect(k1).toMatch(/^[A-Za-z0-9_-]{16,64}$/);
    expect(k1).not.toBe(k2);

    const sigA = { docType: 'BL', lcId: null, files: [{ name: 'a.png', size: 10, lastModified: 100 }] };
    expect(shouldRenewKey(null, sigA)).toBe(true);
    expect(shouldRenewKey(sigA, { ...sigA })).toBe(false);
    expect(shouldRenewKey(sigA, { ...sigA, docType: 'INVOICE' })).toBe(true);
    expect(shouldRenewKey(sigA, { ...sigA, lcId: 'lc1' })).toBe(true);
    expect(shouldRenewKey(sigA, { ...sigA, files: [...sigA.files, { name: 'b.png', size: 20, lastModified: 100 }] })).toBe(true);
    expect(shouldRenewKey(sigA, { ...sigA, files: [{ name: 'a.png', size: 10, lastModified: 101 }] })).toBe(true);
  });

  it('stepLabel, estimateText, and canResumeRead truth table', () => {
    expect(stepLabel('HASHING', t)).toBe('파일 확인 중…');
    expect(stepLabel('READY', t)).toBe('요금을 확인하고 읽기를 시작하세요');
    expect(stepLabel('EXTRACTING', t)).toBe('읽는 중…');
    expect(stepLabel('RETRYING', t)).toBe('의심 칸 다시 읽는 중…');
    expect(stepLabel('IDLE', t)).toBe('');

    expect(estimateText({ estimatedCoins: 10, freeTrialLeft: 2 }, t)).toBe('무료 체험 사용 (남은 2건)');
    expect(estimateText({ estimatedCoins: 10, freeTrialLeft: 0 }, t)).toBe('10코인');

    // 8-row truth table for canResumeRead
    const pW = { sw: false, w: true, v: false };
    const pSW = { sw: true, w: true, v: true };
    const pNone = { sw: false, w: false, v: true };
    expect(canResumeRead({ status: 'UPLOADED', doc_type: 'BL' }, pW)).toBe(true);
    expect(canResumeRead({ status: 'UPLOADED', doc_type: 'BL' }, pNone)).toBe(false);
    expect(canResumeRead({ status: 'UPLOADED', doc_type: 'PACKING' }, pW)).toBe(true);
    expect(canResumeRead({ status: 'UPLOADED', doc_type: 'PACKING' }, pNone)).toBe(false);
    expect(canResumeRead({ status: 'UPLOADED', doc_type: 'INVOICE' }, pSW)).toBe(true);
    expect(canResumeRead({ status: 'UPLOADED', doc_type: 'INVOICE' }, pW)).toBe(false);
    expect(canResumeRead({ status: 'UPLOADED', doc_type: 'AUTO' }, pSW)).toBe(true);
    expect(canResumeRead({ status: 'UPLOADED', doc_type: 'AUTO' }, pW)).toBe(false);
    expect(canResumeRead({ status: 'EXTRACTED', doc_type: 'BL' }, pSW)).toBe(false);
  });

  it('request builders and parsers', () => {
    const creReq = buildCreateRequest('{"foo":1}', 'idem-key-12345678');
    expect(creReq.init.headers).toEqual({
      'Content-Type': 'application/json',
      'Idempotency-Key': 'idem-key-12345678',
    });
    expect(creReq.init.body).toBe('{"foo":1}');

    const upReq = buildUploadedRequest('doc 123/A');
    expect(upReq.url).toBe('/api/trade/documents/doc%20123%2FA/uploaded');
    expect((upReq.init as any).headers).toBeUndefined();
    expect((upReq.init as any).body).toBeUndefined();

    const exReq = buildExtractRequest('d1');
    expect(exReq.url).toBe('/api/trade/documents/d1/extract');
    const advReq = buildAdvanceRequest('d1');
    expect(advReq.url).toBe('/api/trade/documents/d1/advance');

    const putReq = buildPutRequest('https://r2.bucket/upload', { 'Content-Type': 'image/png' }, new Blob(['hi']));
    expect((putReq.init.headers as any).Authorization).toBeUndefined();
    expect(putReq.init.method).toBe('PUT');

    expect(parseCreateResponse({ doc_id: 'd1', uploads: [{ url: 'u', headers: { a: 'b' } }] }, 201)).toEqual({
      ok: true, docId: 'd1', uploads: [{ url: 'u', headers: { a: 'b' } }], replayedStatus: null,
    });
    expect(parseCreateResponse({ doc_id: 'd1', status: 'CONFIRMED' }, 200)).toEqual({
      ok: true, docId: 'd1', uploads: null, replayedStatus: 'CONFIRMED',
    });
    expect(parseCreateResponse({ doc_id: 123 }, 201).ok).toBe(false);

    expect(parseUploadedResponse({ status: 'UPLOADED', page_count: 2, estimated_coins: 5, free_trial_left: 0 })).toEqual({
      ok: true, pageCount: 2, estimatedCoins: 5, freeTrialLeft: 0,
    });
    expect(parseUploadedResponse({ status: 'UPLOADED', page_count: '2' }).ok).toBe(false);

    expect(parseExtractResponse({ status: 'EXTRACTED' })).toEqual({ ok: true, outcome: 'EXTRACTED' });
    expect(parseExtractResponse({ status: 'RETRYING' })).toEqual({ ok: true, outcome: 'RETRYING' });
    expect(parseExtractResponse({ status: 'FAILED', error: { code: 'EMPTY' }, refunded: true })).toEqual({
      ok: true, outcome: 'FAILED', code: 'EMPTY', refunded: true,
    });
    expect(parseExtractResponse({ status: 'UNKNOWN' }).ok).toBe(false);
    expect(parseAdvanceResponse({ status: 'EXTRACTED' })).toEqual({ ok: true });
    expect(parseAdvanceResponse({ status: 'FAILED' }).ok).toBe(false);

    expect(retryAfterSec({ get: (n: string) => n.toLowerCase() === 'retry-after' ? '12' : null })).toBe(12);
    expect(retryAfterSec({ get: () => 'abc' })).toBeNull();
    expect(retryAfterSec({ get: () => '-1' })).toBeNull();
    expect(retryAfterSec({ get: () => null })).toBeNull();
    expect(retryAfterSec({ get: () => '99999' })).toBeNull();
  });
});
