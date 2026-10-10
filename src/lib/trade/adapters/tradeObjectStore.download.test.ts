import { describe, expect, it, vi } from 'vitest';
import { GetObjectCommand } from '@aws-sdk/client-s3';
import { createR2TradeStore } from './tradeObjectStore';
import { TradeAdapterError } from './tradeAdapterTypes';

describe('tradeObjectStore.download', () => {
  it('정상 키 → GetObjectCommand 로 서명 호출 (Key, ResponseContentType, expiresIn: 300)', async () => {
    const presignMock = vi.fn().mockResolvedValue('https://r2.example.com/download-url');
    const store = createR2TradeStore({
      client: {} as any,
      bucket: 'test-bucket',
      presign: presignMock as any,
    });

    const key = 'trade-docs/CC1/DOC1/v1/0.pdf';
    const res = await store.presignDownload({
      key,
      mime: 'application/pdf',
    });

    expect(res).toEqual({
      url: 'https://r2.example.com/download-url',
      expiresInSec: 300,
    });

    expect(presignMock).toHaveBeenCalledTimes(1);
    const [, cmd, options] = presignMock.mock.calls[0];
    expect(cmd).toBeInstanceOf(GetObjectCommand);
    expect(cmd.input.Bucket).toBe('test-bucket');
    expect(cmd.input.Key).toBe(key);
    expect(cmd.input.ResponseContentType).toBe('application/pdf');
    expect(cmd.input.ResponseContentDisposition).toBe('inline');
    expect(options).toEqual({ expiresIn: 300 });
  });

  it('업로드 키, 다른 형식 키, ../ 포함 키는 STORE_ERROR 및 서명 호출 0회', async () => {
    const presignMock = vi.fn();
    const store = createR2TradeStore({
      client: {} as any,
      bucket: 'test-bucket',
      presign: presignMock as any,
    });

    const invalidKeys = [
      'trade-docs/CC1/DOC1/up/0',
      'trade-docs/CC1/DOC1/v1/0.exe',
      'trade-docs/CC1/DOC1/v1/../0.pdf',
      'other-bucket/CC1/DOC1/v1/0.pdf',
      'trade-docs/CC1/DOC1/v1/20.pdf',
      'trade-docs/CC1/DOC1/v1/-1.pdf',
      '',
    ];

    for (const key of invalidKeys) {
      await expect(
        store.presignDownload({ key, mime: 'application/pdf' })
      ).rejects.toThrow(TradeAdapterError);
    }
    expect(presignMock).not.toHaveBeenCalled();
  });

  it('서명이 예외를 던지면 STORE_ERROR (원문 은닉)', async () => {
    const presignMock = vi.fn().mockRejectedValue(new Error('S3_SECRET_INTERNAL_FAIL'));
    const store = createR2TradeStore({
      client: {} as any,
      bucket: 'test-bucket',
      presign: presignMock as any,
    });

    let thrown: any = null;
    try {
      await store.presignDownload({
        key: 'trade-docs/CC1/DOC1/v1/0.png',
        mime: 'image/png',
      });
    } catch (err) {
      thrown = err;
    }

    expect(thrown).toBeInstanceOf(TradeAdapterError);
    expect(thrown.code).toBe('STORE_ERROR');
    expect(thrown.message).not.toContain('S3_SECRET_INTERNAL_FAIL');
  });
});
