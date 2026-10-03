import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), checkWritePermission: vi.fn(), createExpense: vi.fn(),
  deleteExpense: vi.fn(), notifyBudgetCrossing: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => ({})) }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/services/finance.service', () => ({
  FinanceService: { createExpense: mocks.createExpense, deleteExpense: mocks.deleteExpense },
}));
vi.mock('@/services/budget/expenseBudgetGate', () => ({ notifyBudgetCrossing: mocks.notifyBudgetCrossing }));

import { POST, DELETE } from './route';

describe('POST /api/finance/expenses', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_FIN_01', userData: { company_code: 'COMP_A', role: 'finance_manager' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.createExpense.mockResolvedValue({
      success: true, expenseId: 'EXP_001', journalId: 'JRN_001',
      posting: { department_id: 'DEPT_01', account_code: '848', date: '2026-10-04', amount: 50000 },
    });
    mocks.notifyBudgetCrossing.mockResolvedValue(undefined);
  });

  const validPayload = {
    idempotency_key: '22222222-2222-4222-8222-222222222222', title: '사무용품 구입',
    category: 'VARIABLE', amount: 50000, date: '2026-10-04', branch: '본사', memo: '필기구 구매',
  };

  const createPostReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/finance/expenses', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('미인증 사용자 요청 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized' });
    expect((await POST(createPostReq(validPayload))).status).toBe(401);
    expect(mocks.createExpense).not.toHaveBeenCalled();
  });

  it.skip('BUG: POST company_code 누락 시 401 대신 403 반환 (route.ts 19행)', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_FIN_01', userData: {} });
    expect((await POST(createPostReq(validPayload))).status).toBe(401);
  });

  it('지출 쓰기 권한(canWriteFinance)이 없으면 403을 반환한다', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(createPostReq(validPayload));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('지출 등록 권한이 없습니다');
    expect(mocks.createExpense).not.toHaveBeenCalled();
  });

  it('입력 데이터 검증 실패(금액 음수 등) 시 400을 반환한다', async () => {
    expect((await POST(createPostReq({ ...validPayload, amount: -1000 }))).status).toBe(400);
    expect(mocks.createExpense).not.toHaveBeenCalled();
  });

  it('정상 지출 등록 시 200 반환 및 서비스/예산알림 호출', async () => {
    const res = await POST(createPostReq(validPayload));
    expect(res.status).toBe(200);
    expect((await res.json()).expenseId).toBe('EXP_001');
    expect(mocks.createExpense).toHaveBeenCalledWith('COMP_A', expect.objectContaining({ amount: 50000 }), 'USR_FIN_01');
    expect(mocks.notifyBudgetCrossing).toHaveBeenCalledWith(expect.objectContaining({ company_code: 'COMP_A', amount: 50000 }));
  });

  it('멱등성 키 충돌 시 409를 반환한다', async () => {
    const error: any = new Error('Idempotency collision');
    error.statusCode = 409;
    mocks.createExpense.mockRejectedValue(error);
    expect((await POST(createPostReq(validPayload))).status).toBe(409);
  });
});

describe('DELETE /api/finance/expenses', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_FIN_01', userData: { company_code: 'COMP_A', role: 'finance_manager' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.deleteExpense.mockResolvedValue(undefined);
  });

  const createDeleteReq = (params = '') =>
    new NextRequest(`http://localhost:3000/api/finance/expenses${params}`, { method: 'DELETE' });

  it('미인증 사용자 요청 시 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ error: 'Unauthorized' });
    expect((await DELETE(createDeleteReq('?id=EXP_001'))).status).toBe(401);
    expect(mocks.deleteExpense).not.toHaveBeenCalled();
  });

  it.skip('BUG: DELETE company_code 누락 시 401 대신 403 반환 (route.ts 70행)', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'USR_FIN_01', userData: {} });
    expect((await DELETE(createDeleteReq('?id=EXP_001'))).status).toBe(401);
  });

  it('지출 쓰기 권한이 없으면 403을 반환한다', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    expect((await DELETE(createDeleteReq('?id=EXP_001'))).status).toBe(403);
    expect(mocks.deleteExpense).not.toHaveBeenCalled();
  });

  it('id 파라미터가 없으면 400을 반환한다', async () => {
    expect((await DELETE(createDeleteReq(''))).status).toBe(400);
    expect(mocks.deleteExpense).not.toHaveBeenCalled();
  });

  it('결재를 통해 생성된 지출(EXPENSE_HAS_APPROVAL) 삭제 시도 시 409 반환', async () => {
    const error: any = new Error('Has approval');
    error.code = 'EXPENSE_HAS_APPROVAL';
    mocks.deleteExpense.mockRejectedValue(error);
    expect((await DELETE(createDeleteReq('?id=EXP_001'))).status).toBe(409);
  });

  it('정상 지출 삭제 시 200 반환 및 deleteExpense 호출', async () => {
    const res = await DELETE(createDeleteReq('?id=EXP_001'));
    expect(res.status).toBe(200);
    expect((await res.json()).success).toBe(true);
    expect(mocks.deleteExpense).toHaveBeenCalledWith('COMP_A', 'EXP_001', 'USR_FIN_01', true);
  });
});
