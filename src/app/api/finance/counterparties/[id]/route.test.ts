import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  updateCounterparty: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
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
    updateCounterparty: mocks.updateCounterparty,
  };
});

import { PUT } from './route';
import { CounterpartyError } from '@/services/finance/counterparties';

describe('PUT /api/finance/counterparties/[id]', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-fin-1',
      userData: { role: 'finance_manager', company_code: 'COMP-A' },
    });
    mocks.getAdminDb.mockReturnValue({});
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.updateCounterparty.mockResolvedValue({ id: 'cp-10', name: '수정된 거래처' });
  });

  it('미인증 요청 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const req = new NextRequest('http://localhost:3000/api/finance/counterparties/cp-10', {
      method: 'PUT',
      body: JSON.stringify({ name: '수정된 거래처' }),
    });
    const res = await PUT(req, { params: Promise.resolve({ id: 'cp-10' }) });
    expect(res.status).toBe(401);
    expect(mocks.updateCounterparty).not.toHaveBeenCalled();
  });

  it('company_code 누락 시 401 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: {} });
    const req = new NextRequest('http://localhost:3000/api/finance/counterparties/cp-10', {
      method: 'PUT',
      body: JSON.stringify({ name: '수정된 거래처' }),
    });
    const res = await PUT(req, { params: Promise.resolve({ id: 'cp-10' }) });
    expect(res.status).toBe(401);
    expect(mocks.updateCounterparty).not.toHaveBeenCalled();
  });

  it('쓰기 권한(canWriteFinance) 없는 일반 사용자 접근 시 403 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-staff',
      userData: { role: 'staff', company_code: 'COMP-A' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);
    const req = new NextRequest('http://localhost:3000/api/finance/counterparties/cp-10', {
      method: 'PUT',
      body: JSON.stringify({ name: '수정된 거래처' }),
    });
    const res = await PUT(req, { params: Promise.resolve({ id: 'cp-10' }) });
    expect(res.status).toBe(403);
    expect(mocks.updateCounterparty).not.toHaveBeenCalled();
  });

  it('거래처 id 누락 또는 빈 문자열 시 400 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/finance/counterparties/', {
      method: 'PUT',
      body: JSON.stringify({ name: '수정된 거래처' }),
    });
    const res = await PUT(req, { params: Promise.resolve({ id: '' }) });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('거래처 ID가 필요합니다');
    expect(mocks.updateCounterparty).not.toHaveBeenCalled();
  });

  it('존재하지 않는 거래처 수정 시 CounterpartyError 404 반환', async () => {
    mocks.updateCounterparty.mockRejectedValue(
      new CounterpartyError('해당 거래처를 찾을 수 없습니다.', 404, 'NOT_FOUND')
    );
    const req = new NextRequest('http://localhost:3000/api/finance/counterparties/cp-unknown', {
      method: 'PUT',
      body: JSON.stringify({ name: '존재하지 않는 거래처' }),
    });
    const res = await PUT(req, { params: Promise.resolve({ id: 'cp-unknown' }) });
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.code).toBe('NOT_FOUND');
  });

  it('테넌트 격리 및 정상 수정 시 200 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/finance/counterparties/cp-10', {
      method: 'PUT',
      body: JSON.stringify({ company_code: 'ATTACKER_COMP', name: '새 이름' }),
    });
    const res = await PUT(req, { params: Promise.resolve({ id: 'cp-10' }) });
    expect(res.status).toBe(200);
    expect(mocks.updateCounterparty).toHaveBeenCalledWith(
      expect.anything(),
      'COMP-A',
      'user-fin-1',
      'cp-10',
      expect.objectContaining({ name: '새 이름' })
    );
  });
});
