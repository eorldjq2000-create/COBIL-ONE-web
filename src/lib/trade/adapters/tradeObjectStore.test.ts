import { describe, expect, it, vi } from 'vitest';
import { S3Client } from '@aws-sdk/client-s3';
import {
  assertExt,
  assertN,
  assertSegment,
  createDefaultTradeStore,
  createR2TradeStore,
  tradeFinalKey,
  tradeUploadKey,
} from './tradeObjectStore';
import { TradeAdapterError } from './tradeAdapterTypes';

describe('tradeObjectStore', () => {
  it('키 규칙 검증: 정상 및 비정상 세그먼트, n, ext 거부', () => {
    expect(tradeUploadKey('cc_1', 'doc_1', 0)).toBe('trade-docs/cc_1/doc_1/up/0');
    expect(tradeFinalKey('cc_1', 'doc_1', 0, 'pdf')).toBe('trade-docs/cc_1/doc_1/v1/0.pdf');

    const invalidSegments = ['../x', 'a/b', 'sp ace', '한글', 'x'.repeat(65), ''];
    for (const seg of invalidSegments) {
      expect(() => assertSegment(seg)).toThrow(TradeAdapterError);
    }

    const invalidNs = [-1, 20, 1.5, '1' as any];
    for (const n of invalidNs) {
      expect(() => assertN(n)).toThrow(TradeAdapterError);
    }

    const invalidExts = ['exe', 'PDF', 'doc'];
    for (const ext of invalidExts) {
      expect(() => assertExt(ext)).toThrow(TradeAdapterError);
    }
  });

  it('서명 URL 오프라인 시험: 실제 S3Client presignUpload 헤더, 만료시간, 서명 차이 검증', async () => {
    const s3 = new S3Client({
      region: 'auto',
      endpoint: 'https://acct.r2.cloudflarestorage.com',
      credentials: { accessKeyId: 'AKIAFAKEFAKEFAKE', secretAccessKey: 'fake-secret-for-test' },
    });
    const store = createR2TradeStore({ client: s3, bucket: 'test-bucket' });

    const res1 = await store.presignUpload({
      cc: 'CC1', docId: 'DOC1', n: 0, mime: 'application/pdf', sizeBytes: 1024,
    });
    expect(res1.key).toBe('trade-docs/CC1/DOC1/up/0');
    expect(res1.expiresInSec).toBe(300);
    expect(res1.headers).toEqual({ 'Content-Type': 'application/pdf' });
    expect(res1.url).toContain('trade-docs/CC1/DOC1/up/0');
    expect(res1.url).toContain('X-Amz-Expires=300');

    const signedHeadersMatch = res1.url.match(/X-Amz-SignedHeaders=([^&]+)/);
    expect(signedHeadersMatch).toBeTruthy();
    const signedHeaders = decodeURIComponent(signedHeadersMatch![1]).split(';');
    expect(signedHeaders).toContain('content-length');
    expect(signedHeaders).toContain('content-type');
    expect(signedHeaders).toContain('host');

    const res2 = await store.presignUpload({
      cc: 'CC1', docId: 'DOC1', n: 0, mime: 'application/pdf', sizeBytes: 2048,
    });
    const sig1 = new URL(res1.url).searchParams.get('X-Amz-Signature');
    const sig2 = new URL(res2.url).searchParams.get('X-Amz-Signature');
    expect(sig1).not.toBe(sig2);

    const res3 = await store.presignUpload({
      cc: 'CC1', docId: 'DOC1', n: 0, mime: 'image/png', sizeBytes: 1024,
    });
    const sig3 = new URL(res3.url).searchParams.get('X-Amz-Signature');
    expect(sig1).not.toBe(sig3);

    expect(res1.url).not.toContain('assets.cobil.kr');
    expect(res1.key).not.toContain('assets.cobil.kr');
    expect(res1.url).not.toContain('cobilone-assets');
  });

  it('presignUpload 비정상 인자 거부 및 presign 호출 0회', async () => {
    const presignMock = vi.fn();
    const store = createR2TradeStore({ client: {} as any, bucket: 'b', presign: presignMock as any });

    await expect(store.presignUpload({ cc: 'C', docId: 'D', n: 0, mime: 'application/zip' as any, sizeBytes: 10 })).rejects.toThrow(TradeAdapterError);
    await expect(store.presignUpload({ cc: 'C', docId: 'D', n: 0, mime: 'image/png', sizeBytes: 0 })).rejects.toThrow(TradeAdapterError);
    await expect(store.presignUpload({ cc: 'C', docId: 'D', n: 0, mime: 'image/png', sizeBytes: 20 * 1024 * 1024 + 1 })).rejects.toThrow(TradeAdapterError);
    await expect(store.presignUpload({ cc: 'C', docId: 'D', n: 0, mime: 'image/png', sizeBytes: 1.5 })).rejects.toThrow(TradeAdapterError);
    expect(presignMock).not.toHaveBeenCalled();
  });

  it('head, read, remove 동작 및 오류 시 원문 은닉 검증', async () => {
    const mockSend = vi.fn().mockImplementation(async (cmd: any) => {
      const name = cmd.constructor.name;
      if (name === 'HeadObjectCommand') {
        if (cmd.input.Key === 'not-found') throw { name: 'NotFound' };
        if (cmd.input.Key === 'server-err') throw new Error('SECRET-ACCT-999');
        return { ContentLength: 5, ContentType: 'application/pdf' };
      }
      if (name === 'GetObjectCommand') {
        return { Body: { transformToByteArray: async () => new Uint8Array([1, 2, 3, 4, 5]) } };
      }
      return {};
    });

    const store = createR2TradeStore({ client: { send: mockSend }, bucket: 'my-bucket' });

    expect(await store.head('valid-key')).toEqual({ sizeBytes: 5, contentType: 'application/pdf' });
    expect(await store.head('not-found')).toBeNull();

    try {
      await store.head('server-err');
      expect.fail('should throw');
    } catch (err: any) {
      expect(err).toBeInstanceOf(TradeAdapterError);
      expect(err.code).toBe('STORE_ERROR');
      expect(err.message).not.toContain('SECRET-ACCT-999');
    }

    const bytes = await store.read('valid-key');
    expect(bytes).toEqual(new Uint8Array([1, 2, 3, 4, 5]));
    await expect(store.read('not-found')).rejects.toThrow(TradeAdapterError);

    await store.remove('valid-key');
    expect(mockSend).toHaveBeenCalledWith(expect.objectContaining({ input: expect.objectContaining({ Key: 'valid-key' }) }));
  });

  it('promote 동작 검증: Copy 후 Delete 순서, 불변성, 실패 시 Delete 차단', async () => {
    const executedCmds: string[] = [];
    const mockSend = vi.fn().mockImplementation(async (cmd: any) => {
      const name = cmd.constructor.name;
      executedCmds.push(name);
      if (name === 'HeadObjectCommand') {
        if (cmd.input.Key === 'trade-docs/C/D/up/0') return { ContentLength: 10 };
        if (cmd.input.Key === 'trade-docs/C/D/v1/0.pdf') throw { name: 'NotFound' };
        if (cmd.input.Key === 'trade-docs/C/D/v1/1.pdf') return { ContentLength: 10 };
        throw { name: 'NotFound' };
      }
      return {};
    });

    const store = createR2TradeStore({ client: { send: mockSend }, bucket: 'b' });

    await store.promote({ uploadKey: 'trade-docs/C/D/up/0', finalKey: 'trade-docs/C/D/v1/0.pdf' });
    expect(executedCmds.slice(-2)).toEqual(['CopyObjectCommand', 'DeleteObjectCommand']);

    executedCmds.length = 0;
    await expect(store.promote({ uploadKey: 'trade-docs/C/D/up/0', finalKey: 'trade-docs/C/D/v1/1.pdf' })).rejects.toThrow(TradeAdapterError);
    expect(executedCmds).not.toContain('CopyObjectCommand');
    expect(executedCmds).not.toContain('DeleteObjectCommand');

    await expect(store.promote({ uploadKey: 'trade-docs/C/D/up/99', finalKey: 'trade-docs/C/D/v1/0.pdf' })).rejects.toThrow(TradeAdapterError);
    await expect(store.promote({ uploadKey: 'trade-docs/C/D/v1/0.pdf', finalKey: 'trade-docs/C/D/up/0' })).rejects.toThrow(TradeAdapterError);

    const failCopySend = vi.fn().mockImplementation(async (cmd: any) => {
      if (cmd.constructor.name === 'HeadObjectCommand') {
        if (cmd.input.Key.includes('/up/')) return { ContentLength: 10 };
        throw { name: 'NotFound' };
      }
      if (cmd.constructor.name === 'CopyObjectCommand') throw new Error('copy fail');
      return {};
    });
    const failStore = createR2TradeStore({ client: { send: failCopySend }, bucket: 'b' });
    await expect(failStore.promote({ uploadKey: 'trade-docs/C/D/up/0', finalKey: 'trade-docs/C/D/v1/0.pdf' })).rejects.toThrow(TradeAdapterError);
    const deleteCalls = failCopySend.mock.calls.filter((c) => c[0].constructor.name === 'DeleteObjectCommand');
    expect(deleteCalls).toHaveLength(0);
  });

  it('createDefaultTradeStore 환경변수 검증 (비었을 때 NOT_CONFIGURED)', () => {
    const origTrade = process.env.R2_TRADE_BUCKET;
    const origBucket = process.env.R2_BUCKET_NAME;

    delete process.env.R2_TRADE_BUCKET;
    delete process.env.R2_BUCKET_NAME;
    expect(() => createDefaultTradeStore()).toThrow(TradeAdapterError);

    process.env.R2_TRADE_BUCKET = 'my-trade-bucket';
    const store = createDefaultTradeStore();
    expect(store).toBeDefined();

    process.env.R2_TRADE_BUCKET = origTrade;
    process.env.R2_BUCKET_NAME = origBucket;
  });

  it('createDefaultTradeStore: R2_TRADE_BUCKET 없고 R2_BUCKET_NAME 있을 때 TRADE_STORAGE_NOT_CONFIGURED', () => {
    const origTrade = process.env.R2_TRADE_BUCKET;
    const origBucket = process.env.R2_BUCKET_NAME;
    delete process.env.R2_TRADE_BUCKET;
    process.env.R2_BUCKET_NAME = 'public-bucket-fallback';
    try {
      createDefaultTradeStore();
      expect.fail('should throw');
    } catch (err: any) {
      expect(err).toBeInstanceOf(TradeAdapterError);
      expect(err.code).toBe('TRADE_STORAGE_NOT_CONFIGURED');
    }
    process.env.R2_TRADE_BUCKET = origTrade;
    process.env.R2_BUCKET_NAME = origBucket;
  });
});

