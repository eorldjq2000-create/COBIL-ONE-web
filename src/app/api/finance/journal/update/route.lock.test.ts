import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  runTransaction: vi.fn(),
  collection: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: mocks.verifyUser,
}));
vi.mock('@/utils/permissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: mocks.collection,
    runTransaction: mocks.runTransaction,
  },
}));

import { POST } from './route';

const makeReq = (body: unknown) =>
  new NextRequest('http://localhost/api/finance/journal/update', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('POST /api/finance/journal/update month lock & immutability', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin_001',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('기존 전표의 월이 마감된 경우 409 및 쓰기 0회', async () => {
    const mockSet = vi.fn();
    const mockTx = {
      get: vi.fn(async (ref: { id?: string }) => {
        if (ref.id === '2026-08') {
          return { exists: true, data: () => ({ locked: true }) };
        }
        return {
          exists: true,
          data: () => ({
            id: 'j_1',
            status: 'DRAFT',
            date: '2026-08-15',
            description: '마감된 달 전표',
            version: 1,
          }),
        };
      }),
      set: mockSet,
    };
    mocks.runTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => cb(mockTx));
    mocks.collection.mockReturnValue({
      doc: vi.fn((docId?: string) => ({
        id: docId || 'doc-1',
        collection: vi.fn((colName?: string) => ({
          doc: vi.fn((subId?: string) => ({
            id: subId || 'sub-1',
            get: vi.fn().mockResolvedValue({ exists: false }),
          })),
        })),
      })),
    });

    const res = await POST(
      makeReq({
        id: 'j_1',
        payload: { description: '수정 시도' },
      })
    );

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('ACCOUNTING_MONTH_LOCKED');
    expect(body.error).toBe('2026-08은 회계 마감된 달입니다');
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('기존 전표는 열린 달이지만 변경할 새 date 가 마감된 달인 경우 409 및 쓰기 0회', async () => {
    const mockSet = vi.fn();
    const mockTx = {
      get: vi.fn(async (ref: { id?: string }) => {
        if (ref.id === '2026-07') {
          return { exists: true, data: () => ({ locked: true }) };
        }
        if (ref.id === '2026-08') {
          return { exists: false, data: () => ({ locked: false }) };
        }
        return {
          exists: true,
          data: () => ({
            id: 'j_1',
            status: 'DRAFT',
            date: '2026-08-15',
            description: '열린 달 전표',
            version: 1,
          }),
        };
      }),
      set: mockSet,
    };
    mocks.runTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => cb(mockTx));
    mocks.collection.mockReturnValue({
      doc: vi.fn((docId?: string) => ({
        id: docId || 'doc-1',
        collection: vi.fn((colName?: string) => ({
          doc: vi.fn((subId?: string) => ({
            id: subId || 'sub-1',
            get: vi.fn().mockResolvedValue({ exists: false }),
          })),
        })),
      })),
    });

    const res = await POST(
      makeReq({
        id: 'j_1',
        payload: { date: '2026-07-20', description: '과거 마감달로 변경 시도' },
      })
    );

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('ACCOUNTING_MONTH_LOCKED');
    expect(body.error).toBe('2026-07은 회계 마감된 달입니다');
    expect(mockSet).not.toHaveBeenCalled();
  });

  it('확정(POSTED) 전표 수정 시 409 POSTED_ENTRY_IMMUTABLE 및 쓰기 0회', async () => {
    const mockSet = vi.fn();
    const mockTx = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({
          id: 'j_posted',
          status: 'POSTED',
          date: '2026-08-15',
          description: '확정된 전표',
          version: 1,
        }),
      }),
      set: mockSet,
    };
    mocks.runTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => cb(mockTx));
    mocks.collection.mockReturnValue({
      doc: vi.fn().mockReturnValue({
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockReturnValue({}),
        }),
      }),
    });

    const res = await POST(
      makeReq({
        id: 'j_posted',
        payload: { description: '확정 전표 수정 시도' },
      })
    );

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('POSTED_ENTRY_IMMUTABLE');
    expect(body.error).toContain('확정된 전표는 수정할 수 없습니다');
    expect(mockSet).not.toHaveBeenCalled();
  });
});
