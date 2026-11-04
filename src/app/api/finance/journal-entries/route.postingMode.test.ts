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

describe('/api/finance/journal-entries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('POST', () => {
    it('ALL posting mode: forces journal entry status to DRAFT regardless of client status', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', name: 'Accountant Kim', branch_code: 'HQ' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const capturedWrites: any[] = [];
      const runTransaction = vi.fn(async (cb) => {
        const transaction = {
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn((ref, data) => capturedWrites.push({ ref, data })),
        };
        return await cb(transaction);
      });

      const configSnap = {
        exists: true,
        data: () => ({ posting_mode: 'ALL' }),
      };

      const docMock = vi.fn((id?: string) => ({
        id: id || 'entry-draft-id',
        get: vi.fn().mockResolvedValue(id === 'accounting' ? configSnap : { exists: false }),
        collection: vi.fn(() => ({ doc: docMock })),
      }));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: docMock })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-all-mode' },
          body: JSON.stringify({
            type: 'expense',
            status: 'POSTED', // Client requests POSTED, but mode is ALL
            date: '2026-08-18',
            total_amount: 15000,
            description: 'Team coffee',
          }),
        })
      );

      expect(res.status).toBe(200);
      const entryWrite = capturedWrites.find((w) => w.data?.description === 'Team coffee');
      expect(entryWrite).toBeDefined();
      expect(entryWrite.data.status).toBe('DRAFT');
    });

    it('origin=excel 요청 시 기본 모드에서도 AUTO 반영 모드가 적용되어 DRAFT 상태로 저장', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', name: 'Accountant Kim', branch_code: 'HQ' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const capturedWrites: any[] = [];
      const runTransaction = vi.fn(async (cb) => {
        const transaction = {
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn((ref, data) => capturedWrites.push({ ref, data })),
        };
        return await cb(transaction);
      });

      // 기본 모드 (IMPORTANT_ONLY): MANUAL -> POSTED, AUTO -> DRAFT
      const configSnap = {
        exists: true,
        data: () => ({ posting_mode: 'IMPORTANT_ONLY' }),
      };

      const docMock = vi.fn((id?: string) => ({
        id: id || 'entry-excel-id',
        get: vi.fn().mockResolvedValue(id === 'accounting' ? configSnap : { exists: false }),
        collection: vi.fn(() => ({ doc: docMock })),
      }));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: docMock })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries?origin=excel', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-origin-excel' },
          body: JSON.stringify({
            type: 'expense',
            status: 'POSTED', // Client requests POSTED, but origin=excel forces AUTO mode
            date: '2026-08-18',
            total_amount: 20000,
            description: 'Excel imported expense',
          }),
        })
      );

      expect(res.status).toBe(200);
      const entryWrite = capturedWrites.find((w) => w.data?.description === 'Excel imported expense');
      expect(entryWrite).toBeDefined();
      expect(entryWrite.data.status).toBe('DRAFT');
    });
  });
});
