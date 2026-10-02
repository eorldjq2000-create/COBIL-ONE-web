import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

import { POST } from './route';

const makeReq = (body: unknown) =>
  new NextRequest('http://localhost/api/finance/journal/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('POST /api/finance/journal/status month lock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'approver_001',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('대상 전표의 월이 마감된 경우 409 반환 및 쓰기 0회', async () => {
    const mockUpdate = vi.fn();
    const mockDocRef = { id: 'j_locked' };
    const mockTx = {
      get: vi.fn(async (ref: { id?: string }) => {
        if (ref.id === '2026-08') {
          return { exists: true, data: () => ({ locked: true }) };
        }
        return {
          exists: true,
          data: () => ({
            id: 'j_locked',
            status: 'PENDING',
            date: '2026-08-15',
            total_amount: 10000,
            lines: [
              { account_code: '830', debit: 10000, credit: 0 },
              { account_code: '103', debit: 0, credit: 10000 },
            ],
          }),
        };
      }),
      update: mockUpdate,
    };

    mocks.getAdminDb.mockReturnValue({
      runTransaction: vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => cb(mockTx)),
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn((docId?: string) => ({
              id: docId || mockDocRef.id,
            })),
          })),
        })),
      })),
    });

    const res = await POST(
      makeReq({
        id: 'j_locked',
        status: 'POSTED',
      })
    );

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('ACCOUNTING_MONTH_LOCKED');
    expect(body.error).toBe('2026-08은 회계 마감된 달입니다');
    expect(mockUpdate).not.toHaveBeenCalled();
  });
});
