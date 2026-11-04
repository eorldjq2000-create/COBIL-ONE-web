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
    it('creates single journal entry and logs audit action successfully', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', name: 'Accountant Kim', branch_code: 'HQ' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const runTransaction = vi.fn(async (cb) => {
        const transaction = {
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn(),
        };
        return await cb(transaction);
      });

      const docMock = vi.fn((id?: string) => ({
        id: id || 'new-entry-id',
        collection: vi.fn(() => ({ doc: docMock })),
      }));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: docMock })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-uniq-1' },
          body: JSON.stringify({
            type: 'expense',
            date: '2026-08-18',
            total_amount: 35000,
            description: 'Lunch with clients',
          }),
        })
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.id).toBeDefined();
      expect(mocks.logAuditAction).toHaveBeenCalled();
    });

    it('submitJournalEntry 의 실제 페이로드(MANUAL·POSTED·lines 2줄) → 200', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', name: 'Accountant Kim', branch_code: 'HQ' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const runTransaction = vi.fn(async (cb) => {
        const transaction = {
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn(),
        };
        return await cb(transaction);
      });

      const docMock = vi.fn((id?: string) => ({
        id: id || 'manual-entry-id',
        collection: vi.fn(() => ({ doc: docMock })),
      }));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: docMock })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-manual-1' },
          body: JSON.stringify({
            date: '2026-08-18',
            description: '사무용품 구입',
            type: 'MANUAL',
            status: 'POSTED',
            total_amount: 50000,
            client_id: 'client-1',
            client_name: '오피스알파',
            project_id: 'proj-1',
            project_name: '본사 운영',
            lines: [
              { account_code: '505', account_name: '소모품비', debit: 50000, credit: 0, memo: '사무용품 구입' },
              { account_code: '102', account_name: '보통예금', debit: 0, credit: 50000, memo: '사무용품 구입' },
            ],
          }),
        })
      );

      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.id).toBeDefined();
      expect(runTransaction).toHaveBeenCalledTimes(1);
    });

    it('차대 불일치 → 400 + 쓰기 0', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      const runTransaction = vi.fn();
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn() })) })) })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-mismatch-1' },
          body: JSON.stringify({
            date: '2026-08-18',
            description: '차대 불일치 전표',
            type: 'MANUAL',
            status: 'POSTED',
            total_amount: 50000,
            lines: [
              { account_code: '505', account_name: '소모품비', debit: 50000, credit: 0, memo: '차대 불일치' },
              { account_code: '102', account_name: '보통예금', debit: 0, credit: 40000, memo: '차대 불일치' },
            ],
          }),
        })
      );

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toBe('차변과 대변 합계가 일치하지 않습니다.');
      expect(runTransaction).not.toHaveBeenCalled();
    });
  });
});
