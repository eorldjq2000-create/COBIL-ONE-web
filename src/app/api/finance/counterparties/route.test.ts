import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
  checkWritePermission: vi.fn(),
  listCounterparties: vi.fn(),
  createCounterparty: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/services/finance/counterparties', () => {
  class MockCounterpartyError extends Error {
    status: number;
    code: string;
    constructor(message: string, status: number, code: string) {
      super(message);
      this.status = status;
      this.code = code;
    }
  }
  return {
    CounterpartyError: MockCounterpartyError,
    listCounterparties: mocks.listCounterparties,
    createCounterparty: mocks.createCounterparty,
  };
});

import { GET, POST } from './route';
import { CounterpartyError } from '@/services/finance/counterparties';

describe('/api/finance/counterparties', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-fin-1',
      userData: { role: 'finance_manager', company_code: 'COMP-A' },
    });
    mocks.getAdminDb.mockReturnValue({});
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.listCounterparties.mockResolvedValue({ items: [{ id: 'cp-1', name: '거래처1' }], hasMore: false });
    mocks.createCounterparty.mockResolvedValue({ id: 'cp-2', name: '신규 거래처' });
  });

  describe('GET', () => {
    it('미인증 요청 시 401 반환', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const req = new NextRequest('http://localhost:3000/api/finance/counterparties');
      const res = await GET(req);
      expect(res.status).toBe(401);
      expect(mocks.listCounterparties).not.toHaveBeenCalled();
    });

    it('company_code 누락 시 401 반환', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: {} });
      const req = new NextRequest('http://localhost:3000/api/finance/counterparties');
      const res = await GET(req);
      expect(res.status).toBe(401);
      expect(mocks.listCounterparties).not.toHaveBeenCalled();
    });

    it('canViewFinance 권한 부재 시 403 반환', async () => {
      mocks.checkViewPermission.mockResolvedValue(false);
      const req = new NextRequest('http://localhost:3000/api/finance/counterparties');
      const res = await GET(req);
      expect(res.status).toBe(403);
      expect(mocks.listCounterparties).not.toHaveBeenCalled();
    });

    it('정상 조회 시 200 및 거래처 목록 반환', async () => {
      const req = new NextRequest('http://localhost:3000/api/finance/counterparties?q=거래처&limit=10');
      const res = await GET(req);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.success).toBe(true);
      expect(body.items).toHaveLength(1);
      expect(mocks.listCounterparties).toHaveBeenCalledWith(
        expect.anything(),
        'COMP-A',
        expect.objectContaining({ q: '거래처', limit: 10 })
      );
    });
  });

  describe('POST', () => {
    it('미인증 요청 시 401 반환', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
      const req = new NextRequest('http://localhost:3000/api/finance/counterparties', {
        method: 'POST',
        body: JSON.stringify({ name: '신규 거래처' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(401);
      expect(mocks.createCounterparty).not.toHaveBeenCalled();
    });

    it('company_code 누락 시 401 반환', async () => {
      mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: {} });
      const req = new NextRequest('http://localhost:3000/api/finance/counterparties', {
        method: 'POST',
        body: JSON.stringify({ name: '신규 거래처' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(401);
      expect(mocks.createCounterparty).not.toHaveBeenCalled();
    });

    it('canWriteFinance 권한 없는 일반 사용자 요청 시 403 반환', async () => {
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-staff',
        userData: { role: 'staff', company_code: 'COMP-A' },
      });
      mocks.checkWritePermission.mockResolvedValue(false);
      const req = new NextRequest('http://localhost:3000/api/finance/counterparties', {
        method: 'POST',
        body: JSON.stringify({ name: '신규 거래처' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(403);
      expect(mocks.createCounterparty).not.toHaveBeenCalled();
    });

    it('테넌트 격리: body 에 다른 company_code 를 전달해도 세션 회사코드로 생성', async () => {
      const req = new NextRequest('http://localhost:3000/api/finance/counterparties', {
        method: 'POST',
        body: JSON.stringify({ company_code: 'ATTACK_CORP', name: '신규 거래처' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(201);
      expect(mocks.createCounterparty).toHaveBeenCalledWith(
        expect.anything(),
        'COMP-A',
        'user-fin-1',
        expect.objectContaining({ name: '신규 거래처' })
      );
    });

    it('CounterpartyError 발생 시 해당 status 반환', async () => {
      mocks.createCounterparty.mockRejectedValue(
        new CounterpartyError('이미 등록된 사업자번호입니다', 409, 'DUPLICATE_BIZ_NO')
      );
      const req = new NextRequest('http://localhost:3000/api/finance/counterparties', {
        method: 'POST',
        body: JSON.stringify({ name: '중복 거래처' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(409);
      const body = await res.json();
      expect(body.code).toBe('DUPLICATE_BIZ_NO');
    });
  });
});
