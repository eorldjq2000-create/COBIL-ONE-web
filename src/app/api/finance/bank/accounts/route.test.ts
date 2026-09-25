import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  mockDb: {
    collection: vi.fn(),
  },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.mockDb }));

import { GET, POST, maskAccountNumber } from './route';

describe('/api/finance/bank/accounts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('maskAccountNumber', () => {
    it('masks front digits and preserves last 4 characters', () => {
      expect(maskAccountNumber('123456789012')).toBe('********9012');
      expect(maskAccountNumber('110-482-998812')).toBe('***-***-**8812');
      expect(maskAccountNumber('1234')).toBe('1234');
      expect(maskAccountNumber('')).toBe('');
    });
  });

  describe('GET', () => {
    it('returns 401 when unauthenticated', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const req = new NextRequest('http://localhost:3000/api/finance/bank/accounts');
      const res = await GET(req);
      expect(res.status).toBe(401);
    });

    it('returns 403 when user lacks finance permission', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', role: 'staff', custom_permissions: { canViewFinance: false } },
      });
      mocks.checkWritePermission.mockResolvedValue(false);

      const req = new NextRequest('http://localhost:3000/api/finance/bank/accounts');
      const res = await GET(req);
      expect(res.status).toBe(403);
    });

    it('returns accounts with masked account numbers for authorized user', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', role: 'admin' },
      });

      const mockDocs = [
        {
          id: 'acc-1',
          data: () => ({
            bankName: 'KB국민은행',
            accountNumber: '123402-04-567890',
            alias: '법인 주계좌',
            balance: 1000000,
            status: 'ACTIVE',
          }),
        },
      ];

      const mockGet = vi.fn().mockResolvedValue({ docs: mockDocs });
      const mockOrderBy = vi.fn().mockReturnValue({ get: mockGet });
      const mockAccountsCol = { orderBy: mockOrderBy, get: mockGet };
      const mockDoc = { collection: vi.fn().mockReturnValue(mockAccountsCol) };
      mocks.mockDb.collection.mockReturnValue({ doc: vi.fn().mockReturnValue(mockDoc) });

      const req = new NextRequest('http://localhost:3000/api/finance/bank/accounts');
      const res = await GET(req);
      const json = await res.json();

      expect(res.status).toBe(200);
      expect(json.success).toBe(true);
      expect(json.accounts[0].accountNumber).toBe('******-**-**7890');
      expect(json.accounts[0].alias).toBe('법인 주계좌');
    });
  });

  describe('POST', () => {
    it('returns 403 when user lacks write permission', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', role: 'staff' },
      });
      mocks.checkWritePermission.mockResolvedValue(false);

      const req = new NextRequest('http://localhost:3000/api/finance/bank/accounts', {
        method: 'POST',
        body: JSON.stringify({ action: 'CREATE', payload: { bankName: '신한은행', accountNumber: '110-123-456789' } }),
      });
      const res = await POST(req);
      expect(res.status).toBe(403);
    });

    it('returns 409 when account number already exists (0 writes assertion)', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', role: 'master' },
      });

      const mockSet = vi.fn();
      const mockWhere = vi.fn().mockReturnValue({
        limit: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({ empty: false }), // 이미 존재!
        }),
      });

      const mockAccountsCol = {
        where: mockWhere,
        doc: vi.fn().mockReturnValue({ set: mockSet }),
      };
      const mockDoc = { collection: vi.fn().mockReturnValue(mockAccountsCol) };
      mocks.mockDb.collection.mockReturnValue({ doc: vi.fn().mockReturnValue(mockDoc) });

      const req = new NextRequest('http://localhost:3000/api/finance/bank/accounts', {
        method: 'POST',
        body: JSON.stringify({
          action: 'CREATE',
          payload: { bankName: '국민은행', accountNumber: '1234-5678-9012' },
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(409);
      // 거부는 쓰기 0회 단언!
      expect(mockSet).not.toHaveBeenCalled();
    });

    it('creates account and returns masked account number in response', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-1',
        userData: { company_code: 'COMP-A', role: 'master' },
      });

      const mockSet = vi.fn().mockResolvedValue(undefined);
      const mockWhere = vi.fn().mockReturnValue({
        limit: vi.fn().mockReturnValue({
          get: vi.fn().mockResolvedValue({ empty: true }),
        }),
      });

      const newDocRef = { id: 'new-acc-id', set: mockSet };
      const mockAccountsCol = {
        where: mockWhere,
        doc: vi.fn().mockReturnValue(newDocRef),
      };
      const mockDoc = { collection: vi.fn().mockReturnValue(mockAccountsCol) };
      mocks.mockDb.collection.mockReturnValue({ doc: vi.fn().mockReturnValue(mockDoc) });

      const req = new NextRequest('http://localhost:3000/api/finance/bank/accounts', {
        method: 'POST',
        body: JSON.stringify({
          action: 'CREATE',
          payload: {
            bankName: '우리은행',
            accountNumber: '1002-123-456789',
            alias: '운영비 계좌',
            initialBalance: 5000000,
          },
        }),
      });

      const res = await POST(req);
      expect(res.status).toBe(201);
      const json = await res.json();
      expect(json.success).toBe(true);
      // 전체 계좌번호가 아닌 마스킹된 번호로 응답 단언
      expect(json.account.accountNumber).toBe('****-***-**6789');
      // DB에는 전체 계좌번호가 저장되었는지 단언
      expect(mockSet).toHaveBeenCalledWith(
        expect.objectContaining({
          accountNumber: '1002-123-456789',
          balance: 5000000,
          bankName: '우리은행',
          alias: '운영비 계좌',
        })
      );
    });
  });
});
