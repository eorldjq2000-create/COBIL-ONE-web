import { describe, expect, it } from 'vitest';
import {
  createMemoryTradeStore,
  createMockExtractor,
  createMockRetry,
} from './mockAdapters';
import { TradeAdapterError, TradeFile } from '../tradeAdapterTypes';

describe('mockAdapters', () => {
  const dummyFile: TradeFile = { bytes: new Uint8Array([1, 2, 3]), mime: 'application/pdf' };

  it('createMockExtractor 인터페이스 만족, calls 기록 및 스크립트 외 입력 거부', async () => {
    const mockExtractor = createMockExtractor({
      extract: {
        BL: {
          fields: { bl_number: { value: 'BL-123' } },
          model_version: 'mock-model',
        },
      },
      classify: 'BL',
    });

    const res = await mockExtractor.extract({ files: [dummyFile], docType: 'BL' });
    expect(res.fields.bl_number.value).toBe('BL-123');
    expect(mockExtractor.calls).toHaveLength(1);

    const cls = await mockExtractor.classify({ files: [dummyFile] });
    expect(cls).toBe('BL');
    expect(mockExtractor.calls).toHaveLength(2);

    await expect(
      mockExtractor.extract({ files: [dummyFile], docType: 'INVOICE' })
    ).rejects.toThrow(TradeAdapterError);

    const errorExtractor = createMockExtractor({
      extract: { BL: new TradeAdapterError('TIMEOUT') },
      classify: new TradeAdapterError('TIMEOUT'),
    });
    await expect(errorExtractor.extract({ files: [dummyFile], docType: 'BL' })).rejects.toThrowError('TIMEOUT');
    await expect(errorExtractor.classify({ files: [dummyFile] })).rejects.toThrowError('TIMEOUT');
  });

  it('createMockRetry 인터페이스 만족, calls 기록 및 스크립트 외 입력 거부', async () => {
    const mockRetry = createMockRetry({
      'BL:bl_number,vessel': {
        bl_number: { value: 'RETRIED_BL' },
        vessel: { value: 'RETRIED_VESSEL' },
      },
    });

    const res = await mockRetry.retry({
      file: dummyFile,
      docType: 'BL',
      fieldNames: ['bl_number', 'vessel'],
    });
    expect(res.fields.bl_number).toEqual({ value: 'RETRIED_BL' });
    expect(mockRetry.calls).toHaveLength(1);

    await expect(
      mockRetry.retry({
        file: dummyFile,
        docType: 'BL',
        fieldNames: ['shipper'],
      })
    ).rejects.toThrow(TradeAdapterError);
  });

  it('createMemoryTradeStore 실구현과 동일한 입력 거부 및 검증 (잘못된 키, 덮어쓰기, 없는 키 read)', async () => {
    const memStore = createMemoryTradeStore();

    const presign = await memStore.presignUpload({
      cc: 'C1',
      docId: 'D1',
      n: 0,
      mime: 'application/pdf',
      sizeBytes: 100,
    });
    expect(presign.url).toBe('memory://bucket/trade-docs/C1/D1/up/0');
    expect(presign.key).toBe('trade-docs/C1/D1/up/0');

    await expect(
      memStore.presignUpload({
        cc: 'C1',
        docId: 'D1',
        n: 0,
        mime: 'application/zip' as any,
        sizeBytes: 100,
      })
    ).rejects.toThrow(TradeAdapterError);

    expect(await memStore.head('not-exist')).toBeNull();
    await expect(memStore.read('not-exist')).rejects.toThrow(TradeAdapterError);

    memStore.putForTest('trade-docs/C1/D1/up/0', new Uint8Array([7, 8, 9]), 'application/pdf');
    expect(await memStore.read('trade-docs/C1/D1/up/0')).toEqual(new Uint8Array([7, 8, 9]));
    expect(memStore.keys()).toContain('trade-docs/C1/D1/up/0');

    await memStore.promote({
      uploadKey: 'trade-docs/C1/D1/up/0',
      finalKey: 'trade-docs/C1/D1/v1/0.pdf',
    });
    expect(memStore.keys()).toContain('trade-docs/C1/D1/v1/0.pdf');
    expect(memStore.keys()).not.toContain('trade-docs/C1/D1/up/0');

    memStore.putForTest('trade-docs/C1/D1/up/0', new Uint8Array([1]), 'application/pdf');
    await expect(
      memStore.promote({
        uploadKey: 'trade-docs/C1/D1/up/0',
        finalKey: 'trade-docs/C1/D1/v1/0.pdf',
      })
    ).rejects.toThrow(TradeAdapterError);

    await expect(
      memStore.promote({
        uploadKey: 'invalid-up-key',
        finalKey: 'trade-docs/C1/D1/v1/0.pdf',
      })
    ).rejects.toThrow(TradeAdapterError);

    await memStore.remove('trade-docs/C1/D1/v1/0.pdf');
    expect(memStore.keys()).not.toContain('trade-docs/C1/D1/v1/0.pdf');
  });
});
