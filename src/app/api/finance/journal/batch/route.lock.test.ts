import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  getAdminApp: vi.fn(),
  checkWritePermission: vi.fn(),
  getMessaging: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
  getAdminApp: mocks.getAdminApp,
}));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/messaging', () => ({ getMessaging: mocks.getMessaging }));

import { POST } from './route';

const makeReq = (body: unknown) =>
  new NextRequest('http://localhost/api/finance/journal/batch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('POST /api/finance/journal/batch lock & immutability', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin-1',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getMessaging.mockReturnValue({
      send: vi.fn().mockResolvedValue('msg-id'),
    });
  });

  it('batch 가 POSTED 전표를 REJECTED 로 바꾸지 못하고 건너뛴다', async () => {
    const mockBatchUpdate = vi.fn();
    const mockBatchCommit = vi.fn().mockResolvedValue(undefined);
    const mockJobSet = vi.fn().mockResolvedValue(undefined);
    const mockJobUpdate = vi.fn().mockResolvedValue(undefined);

    const mockPostedSnap = {
      exists: true,
      data: () => ({
        id: 'j_posted',
        status: 'POSTED',
        date: '2026-08-15',
        total_amount: 10000,
      }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId?: string) => {
          if (colName === 'Companies') {
            return {
              collection: vi.fn((subCol: string) => ({
                doc: vi.fn((subDocId?: string) => {
                  if (subCol === 'BatchJobs') {
                    return { id: subDocId || 'job-1', set: mockJobSet, update: mockJobUpdate };
                  }
                  if (subCol === 'JournalEntries') {
                    return { id: subDocId || 'j_posted', get: vi.fn().mockResolvedValue(mockPostedSnap) };
                  }
                  return { id: subDocId || 'sub-doc', get: vi.fn().mockResolvedValue({ exists: false }) };
                }),
              })),
            };
          }
          return { id: docId };
        }),
      })),
      batch: vi.fn(() => ({
        update: mockBatchUpdate,
        commit: mockBatchCommit,
      })),
    });

    const res = await POST(
      makeReq({
        action: 'REJECT',
        itemIds: ['j_posted'],
      })
    );

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.processed).toBe(0);
    expect(body.skipped).toBe(1);
    expect(body.skippedReasons[0]).toMatchObject({
      id: 'j_posted',
      reason: 'INVALID_STATUS',
      currentStatus: 'POSTED',
    });
    expect(mockBatchUpdate).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('후보 전표의 월이 마감된 경우 409 반환 및 쓰기 0회', async () => {
    const mockBatchUpdate = vi.fn();
    const mockBatchCommit = vi.fn().mockResolvedValue(undefined);
    const mockJobSet = vi.fn().mockResolvedValue(undefined);
    const mockJobUpdate = vi.fn().mockResolvedValue(undefined);

    const mockDraftSnap = {
      exists: true,
      data: () => ({
        id: 'j_draft_locked',
        status: 'DRAFT',
        date: '2026-08-15',
        total_amount: 10000,
      }),
    };

    const mockLockSnap = {
      exists: true,
      data: () => ({ locked: true }),
    };

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId?: string) => {
          if (colName === 'Companies') {
            return {
              collection: vi.fn((subCol: string) => ({
                doc: vi.fn((subDocId?: string) => {
                  if (subCol === 'BatchJobs') {
                    return { id: subDocId || 'job-1', set: mockJobSet, update: mockJobUpdate };
                  }
                  if (subCol === 'JournalEntries') {
                    return { id: subDocId || 'j_draft_locked', get: vi.fn().mockResolvedValue(mockDraftSnap) };
                  }
                  if (subCol === 'AccountingLocks') {
                    return { id: subDocId || '2026-08', get: vi.fn().mockResolvedValue(mockLockSnap) };
                  }
                  return { id: subDocId || 'sub-doc', get: vi.fn().mockResolvedValue({ exists: false }) };
                }),
              })),
            };
          }
          return { id: docId };
        }),
      })),
      batch: vi.fn(() => ({
        update: mockBatchUpdate,
        commit: mockBatchCommit,
      })),
    });

    const res = await POST(
      makeReq({
        action: 'APPROVE',
        itemIds: ['j_draft_locked'],
      })
    );

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('ACCOUNTING_MONTH_LOCKED');
    expect(body.error).toBe('2026-08은 회계 마감된 달입니다');
    expect(mockBatchUpdate).not.toHaveBeenCalled();
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });
});
