import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  logAuditAction: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/utils/auditLogger', () => ({ logAuditAction: mocks.logAuditAction }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

const makePostReq = (body: unknown) =>
  new NextRequest('http://localhost:3000/api/finance/journal-entries', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': 'idemp-lock-test-1',
    },
    body: JSON.stringify(body),
  });

describe('POST /api/finance/journal-entries month lock', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'writer-1',
      userData: {
        company_code: 'COMP-A',
        role: 'admin',
        name: '회계담당자',
      },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('rejects POST with 409 and 0 writes when target month is locked', async () => {
    const mockSet = vi.fn();
    const mockRunTransaction = vi.fn(async (cb: (tx: unknown) => Promise<unknown>) => {
      const mockTx = {
        get: vi.fn(async (docRef: { id?: string }) => {
          if (docRef.id === 'idemp-lock-test-1') {
            return { exists: false, data: () => null };
          }
          // AccountingLocks doc check
          return {
            exists: true,
            data: () => ({ locked: true }),
          };
        }),
        set: mockSet,
      };
      return cb(mockTx);
    });

    const mockDocRef = {
      id: 'generated-id-1',
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn((docId?: string) => ({
          id: docId || 'doc-1',
          collection: vi.fn(() => ({
            doc: vi.fn((subId?: string) => ({
              id: subId || mockDocRef.id,
              get: vi.fn().mockResolvedValue({ exists: false }),
            })),
          })),
        })),
      })),
      runTransaction: mockRunTransaction,
    });

    const validPayload = {
      date: '2026-08-15',
      description: '사무용품 구입',
      total_amount: 11000,
      type: 'MANUAL',
      lines: [
        { account_code: '830', account_name: '소모품비', debit: 11000, credit: 0 },
        { account_code: '103', account_name: '보통예금', debit: 0, credit: 11000 },
      ],
    };

    const res = await POST(makePostReq(validPayload));
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.code).toBe('ACCOUNTING_MONTH_LOCKED');
    expect(data.error).toBe('2026-08은 회계 마감된 달입니다');
    expect(mockSet).not.toHaveBeenCalled();
  });
});
