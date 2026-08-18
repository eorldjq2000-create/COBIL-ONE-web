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

import { GET, POST } from './route';

describe('/api/finance/journal-entries', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('GET', () => {
    it('returns 401 when unauthorized', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

      const res = await GET(new NextRequest('http://localhost:3000/api/finance/journal-entries'));
      expect(res.status).toBe(401);
    });

    it('returns list of journal entries successfully', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        userData: { company_code: 'COMP-A' },
      });

      const mockSnap = {
        docs: [
          {
            id: 'entry-1',
            data: () => ({
              type: 'expense',
              date: '2026-08-18',
              total_amount: 50000,
              description: 'Office Snacks',
            }),
          },
        ],
      };

      const queryMock = {
        where: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        get: vi.fn().mockResolvedValue(mockSnap),
      };

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            collection: vi.fn(() => queryMock),
          })),
        })),
      });

      const res = await GET(new NextRequest('http://localhost:3000/api/finance/journal-entries'));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.entries).toHaveLength(1);
      expect(json.entries[0].description).toBe('Office Snacks');
    });
  });

  describe('POST', () => {
    it('rejects without canWriteFinance permission with 403', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A' },
      });
      mocks.checkWritePermission.mockResolvedValue(false);
      mocks.getAdminDb.mockReturnValue({});

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-1' },
          body: JSON.stringify({
            type: 'expense',
            date: '2026-08-18',
            total_amount: 10000,
            description: 'Pen',
          }),
        })
      );

      expect(res.status).toBe(403);
    });

    it('rejects payload missing Idempotency-Key with 400', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);
      mocks.getAdminDb.mockReturnValue({});

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          body: JSON.stringify({
            type: 'expense',
            date: '2026-08-18',
            total_amount: 10000,
            description: 'Pen',
          }),
        })
      );

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toContain('Idempotency-Key');
    });

    it('rejects invalid payload failing Zod validation with 400', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A' },
      });
      mocks.checkWritePermission.mockResolvedValue(true);
      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn() })) })) })),
      });

      const res = await POST(
        new NextRequest('http://localhost:3000/api/finance/journal-entries', {
          method: 'POST',
          headers: { 'Idempotency-Key': 'key-1' },
          body: JSON.stringify({
            type: 'invalid_type', // Invalid enum
            date: 'invalid_date',
            total_amount: -100, // Negative amount
            description: '',
          }),
        })
      );

      expect(res.status).toBe(400);
      const json = await res.json();
      expect(json.error).toContain('Invalid payload');
    });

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
  });
});
