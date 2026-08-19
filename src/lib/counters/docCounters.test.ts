import { describe, it, expect, vi, beforeEach } from 'vitest';
import { generateDocNumber } from './docCounters';
import { getAdminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(),
}));

describe('docCounters - Atomic Document Numbering Engine', () => {
  let mockDocSnap: any;
  let mockDocRef: any;
  let mockCollection: any;
  let mockDoc: any;
  let mockAdminDb: any;
  let mockTx: any;

  beforeEach(() => {
    vi.clearAllMocks();

    mockDocSnap = {
      exists: false,
      data: vi.fn(() => ({})),
    };

    mockDocRef = {
      id: 'SO_202608',
    };

    mockTx = {
      get: vi.fn().mockImplementation(async () => mockDocSnap),
      set: vi.fn(),
    };

    mockDoc = vi.fn().mockReturnValue(mockDocRef);
    mockCollection = vi.fn().mockReturnValue({
      doc: mockDoc,
    });

    mockAdminDb = {
      collection: vi.fn().mockReturnValue({
        doc: vi.fn().mockReturnValue({
          collection: mockCollection,
        }),
      }),
      runTransaction: vi.fn().mockImplementation(async (callback: any) => {
        return await callback(mockTx);
      }),
    };

    (getAdminDb as any).mockReturnValue(mockAdminDb);
  });

  it('첫 번째 문서 번호 생성 시 00001로 채번한다', async () => {
    const fixedDate = new Date('2026-08-19T00:00:00Z');
    const docNumber = await generateDocNumber({
      companyCode: 'COMP-001',
      prefix: 'NCR',
      date: fixedDate,
    });

    expect(docNumber).toBe('NCR-202608-00001');
    expect(mockTx.set).toHaveBeenCalledWith(
      mockDocRef,
      expect.objectContaining({
        prefix: 'NCR',
        year_month: '202608',
        current_seq: 1,
      }),
      { merge: true }
    );
  });

  it('기존 시퀀스가 있는 경우 다음 번호(00002)로 증가한다', async () => {
    mockDocSnap.exists = true;
    mockDocSnap.data.mockReturnValue({ current_seq: 42 });

    const fixedDate = new Date('2026-08-19T00:00:00Z');
    const docNumber = await generateDocNumber({
      companyCode: 'COMP-001',
      prefix: 'SO',
      date: fixedDate,
    });

    expect(docNumber).toBe('SO-202608-00043');
    expect(mockTx.set).toHaveBeenCalledWith(
      mockDocRef,
      expect.objectContaining({
        current_seq: 43,
      }),
      { merge: true }
    );
  });

  it('외부 트랜잭션 주입 시 주입된 트랜잭션 컨텍스트 내에서 실행된다', async () => {
    const customTx = {
      get: vi.fn().mockResolvedValue({ exists: false, data: () => ({}) }),
      set: vi.fn(),
    };

    const docNumber = await generateDocNumber({
      companyCode: 'COMP-001',
      prefix: 'CAPA',
      transaction: customTx as any,
      date: new Date('2026-08-19T00:00:00Z'),
    });

    expect(docNumber).toBe('CAPA-202608-00001');
    expect(customTx.set).toHaveBeenCalled();
    expect(mockAdminDb.runTransaction).not.toHaveBeenCalled();
  });

  it('companyCode 또는 prefix 누락 시 예외를 던진다', async () => {
    await expect(
      generateDocNumber({
        companyCode: '',
        prefix: 'NCR',
      })
    ).rejects.toThrow('companyCode and prefix are required');

    await expect(
      generateDocNumber({
        companyCode: 'COMP-001',
        prefix: '',
      })
    ).rejects.toThrow('companyCode and prefix are required');
  });
});
