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
    it('status APPROVED → 400 + 쓰기 0', async () => {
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
          headers: { 'Idempotency-Key': 'key-approved-1' },
          body: JSON.stringify({
            date: '2026-08-18',
            description: '자가 승인 시도 전표',
            type: 'MANUAL',
            status: 'APPROVED',
            total_amount: 50000,
            lines: [
              { account_code: '505', account_name: '소모품비', debit: 50000, credit: 0, memo: '승인 시도' },
              { account_code: '102', account_name: '보통예금', debit: 0, credit: 50000, memo: '승인 시도' },
            ],
          }),
        })
      );

      expect(res.status).toBe(400);
      expect(runTransaction).not.toHaveBeenCalled();
    });

    it('모르는 필드 is_admin_override → 저장 문서에 없음', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', name: 'Accountant Kim', branch_code: 'HQ' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      let savedData: any = null;
      const runTransaction = vi.fn(async (cb) => {
        const transaction = {
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn((_ref, data) => {
            if (data && data.description === '오버라이드 테스트') {
              savedData = data;
            }
          }),
        };
        return await cb(transaction);
      });

      const docMock = vi.fn((id?: string) => ({
        id: id || 'override-entry-id',
        collection: vi.fn(() => ({ doc: docMock })),
      }));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: docMock })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-unknown-1' },
          body: JSON.stringify({
            type: 'expense',
            date: '2026-08-18',
            total_amount: 35000,
            description: '오버라이드 테스트',
            is_admin_override: true,
          }),
        })
      );

      expect(res.status).toBe(200);
      expect(savedData).toBeDefined();
      expect(savedData.is_admin_override).toBeUndefined();
    });

    it('클라가 source: BAD_DEBT_ALLOWANCE·app_version:2·migrated_from_v1:true 보냄 → 200 저장, 저장 문서에 세 키 없음', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', name: 'Accountant Kim', branch_code: 'HQ' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);

      let savedData: any = null;
      const runTransaction = vi.fn(async (cb) => {
        const transaction = {
          get: vi.fn().mockResolvedValue({ exists: false }),
          set: vi.fn((_ref, data) => {
            if (data && data.description === '오프라인 큐 마이그레이션 전표') {
              savedData = data;
            }
          }),
        };
        return await cb(transaction);
      });

      const docMock = vi.fn((id?: string) => ({
        id: id || 'source-tamper-entry-id',
        collection: vi.fn(() => ({ doc: docMock })),
      }));

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: docMock })),
        runTransaction,
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-source-tamper-1' },
          body: JSON.stringify({
            type: 'MANUAL',
            date: '2026-08-18',
            total_amount: 50000,
            description: '오프라인 큐 마이그레이션 전표',
            source: 'BAD_DEBT_ALLOWANCE',
            app_version: 2,
            migrated_from_v1: true,
            lines: [
              { account_code: '505', account_name: '소모품비', debit: 50000, credit: 0 },
              { account_code: '102', account_name: '보통예금', debit: 0, credit: 50000 },
            ],
          }),
        })
      );

      expect(res.status).toBe(200);
      expect(savedData).toBeDefined();
      expect(savedData.source).toBeUndefined();
      expect(savedData.app_version).toBeUndefined();
      expect(savedData.migrated_from_v1).toBeUndefined();
    });
  });
});
