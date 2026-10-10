import { describe, expect, it, vi } from 'vitest';
import {
  createUpstageRetry,
  readUpstageKey,
  UPSTAGE_ENDPOINT,
  UPSTAGE_MODEL,
  UPSTAGE_SCHEMA_NAME,
} from './fieldRetry';
import { UPSTAGE_DATA_POLICY, UPSTAGE_TERMS_VERIFIED } from './upstagePolicy';
import { TradeAdapterError, TradeFile } from './tradeAdapterTypes';

describe('fieldRetry', () => {
  const dummyFile: TradeFile = { bytes: new Uint8Array([1, 2, 3]), mime: 'application/pdf' };

  it('정상 재시도 호출: URL, Header, Body, Schema 및 반환값 검증', async () => {
    let capturedUrl = '';
    let capturedOpts: any = null;

    const mockFetch = vi.fn().mockImplementation((url, opts) => {
      capturedUrl = url;
      capturedOpts = opts;
      return Promise.resolve({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  bl_number: 'BL-RETRIED-1',
                  vessel: 'OCEAN STAR',
                }),
              },
            },
          ],
        }),
      });
    });

    const retryExtractor = createUpstageRetry({
      getKey: async () => 'UPSTAGE_SECRET_KEY_123',
      fetchFn: mockFetch as any,
    });

    const res = await retryExtractor.retry({
      file: dummyFile,
      docType: 'BL',
      fieldNames: ['bl_number', 'vessel'],
    });

    expect(res.fields.bl_number).toEqual({ value: 'BL-RETRIED-1' });
    expect(res.fields.vessel).toEqual({ value: 'OCEAN STAR' });
    expect((res.fields.bl_number as any).evidence_text).toBeUndefined();
    expect((res.fields.bl_number as any).page).toBeUndefined();

    expect(capturedUrl).toBe(UPSTAGE_ENDPOINT);
    expect(capturedUrl).not.toContain('UPSTAGE_SECRET_KEY_123');
    expect(capturedOpts.method).toBe('POST');
    expect(capturedOpts.headers.Authorization).toBe('Bearer UPSTAGE_SECRET_KEY_123');
    expect(capturedOpts.headers['Content-Type']).toBe('application/json');

    const body = JSON.parse(capturedOpts.body);
    expect(body.model).toBe(UPSTAGE_MODEL);
    expect(body.messages[0].content[0].image_url.url).toBe(
      `data:application/octet-stream;base64,${Buffer.from([1, 2, 3]).toString('base64')}`
    );
    expect(body.response_format.json_schema.name).toBe(UPSTAGE_SCHEMA_NAME);
    expect(body.response_format.json_schema.name.length).toBeLessThanOrEqual(64);
    expect(body.response_format.json_schema.schema.additionalProperties).toBe(false);
    expect(Object.keys(body.response_format.json_schema.schema.properties).sort()).toEqual(['bl_number', 'vessel'].sort());
  });

  it('변형 응답 처리: choices 없음, content 비JSON, 요청 외 키, ok:false, TimeoutError, 일반 오류', async () => {
    const makeRetry = (mockResp: any) =>
      createUpstageRetry({
        getKey: async () => 'KEY',
        fetchFn: vi.fn().mockImplementation(() => mockResp),
      });

    const okWrap = (content: any) => ({
      ok: true,
      json: async () => ({ choices: [{ message: { content } }] }),
    });

    await expect(makeRetry(Promise.resolve({ ok: true, json: async () => ({ choices: [] }) })).retry({ file: dummyFile, docType: 'BL', fieldNames: ['bl_number'] })).rejects.toThrow(TradeAdapterError);
    await expect(makeRetry(Promise.resolve(okWrap('not-json'))).retry({ file: dummyFile, docType: 'BL', fieldNames: ['bl_number'] })).rejects.toThrow(TradeAdapterError);
    await expect(makeRetry(Promise.resolve(okWrap(JSON.stringify({ bl_number: '1', unknown: '2' })))).retry({ file: dummyFile, docType: 'BL', fieldNames: ['bl_number'] })).rejects.toThrow(TradeAdapterError);
    await expect(makeRetry(Promise.resolve(okWrap(JSON.stringify(['item'])))).retry({ file: dummyFile, docType: 'BL', fieldNames: ['bl_number'] })).rejects.toThrow(TradeAdapterError);

    const sensitiveMsg = 'SECRET-XYZ-LEAK';
    const failResp = makeRetry(Promise.resolve({ ok: false, status: 500, text: async () => sensitiveMsg }));
    try {
      await failResp.retry({ file: dummyFile, docType: 'BL', fieldNames: ['bl_number'] });
      expect.fail('should throw');
    } catch (err: any) {
      expect(err).toBeInstanceOf(TradeAdapterError);
      expect(err.code).toBe('RETRY_FAILED');
      expect(err.message).not.toContain(sensitiveMsg);
    }

    const timeoutRetry = makeRetry(Promise.reject({ name: 'TimeoutError' }));
    await expect(timeoutRetry.retry({ file: dummyFile, docType: 'BL', fieldNames: ['bl_number'] })).rejects.toThrowError('TIMEOUT');

    const genericErrorRetry = makeRetry(Promise.reject(new Error('connection failed')));
    await expect(genericErrorRetry.retry({ file: dummyFile, docType: 'BL', fieldNames: ['bl_number'] })).rejects.toThrowError('RETRY_FAILED');
  });

  it('입력 유효성 검사 실패 시 fetchFn 및 getKey 호출이 0회이다', async () => {
    const getKey = vi.fn();
    const fetchFn = vi.fn();
    const retryExtractor = createUpstageRetry({ getKey, fetchFn });

    await expect(retryExtractor.retry({ file: dummyFile, docType: 'BL', fieldNames: [] })).rejects.toThrow(TradeAdapterError);
    await expect(retryExtractor.retry({ file: dummyFile, docType: 'BL', fieldNames: ['non_existent'] })).rejects.toThrow(TradeAdapterError);
    await expect(retryExtractor.retry({ file: { bytes: new Uint8Array([]), mime: 'image/png' }, docType: 'BL', fieldNames: ['bl_number'] })).rejects.toThrow(TradeAdapterError);
    const huge = { bytes: new Uint8Array(20 * 1024 * 1024 + 1), mime: 'application/pdf' as const };
    await expect(retryExtractor.retry({ file: huge, docType: 'BL', fieldNames: ['bl_number'] })).rejects.toThrow(TradeAdapterError);

    expect(getKey).not.toHaveBeenCalled();
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('readUpstageKey 정상 및 예외 케이스 검증', async () => {
    const makeDb = (val: any) => ({
      collection: () => ({
        doc: () => ({
          get: async () => ({
            exists: val !== undefined,
            data: () => ({ upstage_key: val }),
          }),
        }),
      }),
    });

    expect(await readUpstageKey(makeDb('valid-key') as any)).toBe('valid-key');
    await expect(readUpstageKey(makeDb(undefined) as any)).rejects.toThrow(TradeAdapterError);
    await expect(readUpstageKey(makeDb('   ') as any)).rejects.toThrow(TradeAdapterError);
    await expect(readUpstageKey(makeDb(12345) as any)).rejects.toThrow(TradeAdapterError);
    await expect(readUpstageKey(null as any)).rejects.toThrow(TradeAdapterError);
  });

  it('Upstage 정책 및 확인 플래그 상수 검증', () => {
    expect(UPSTAGE_DATA_POLICY.provisional).toBe(true);
    expect(UPSTAGE_DATA_POLICY.processing_country).toBe('UNCONFIRMED');
    expect(UPSTAGE_DATA_POLICY.retention_days).toBeNull();
    expect(UPSTAGE_TERMS_VERIFIED).toBe(false);
  });
});
