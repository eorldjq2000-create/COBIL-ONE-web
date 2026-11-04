import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { currentAiTokenBalance, DEFAULT_AI_TOKEN_BALANCE } from '@/lib/aiTokenDefaults';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: vi.fn(),
}));

let writeOccurred = false;
const mockCompanyUpdate = vi.fn();
const mockCompanyGet = vi.fn();
const mockLedgerDoc = vi.fn((id?: string) => ({
  id: id || 'mock_ledger_id',
  get: vi.fn(async () => ({ exists: false, data: () => ({}) })),
}));
const mockCompanyDoc = vi.fn(() => ({
  get: mockCompanyGet,
  update: mockCompanyUpdate,
  collection: vi.fn((col: string) => (col === 'CoinTransactions' ? { doc: mockLedgerDoc } : { doc: vi.fn(() => ({ get: vi.fn(async () => ({ exists: false })), set: vi.fn() })) })),
}));

const mockTransactionGet = vi.fn(async (ref: any) => {
  if (writeOccurred) throw new Error('Firestore Error: Reads cannot follow writes in a transaction.');
  return ref && typeof ref.get === 'function' ? ref.get() : mockCompanyGet(ref);
});
const mockTransactionUpdate = vi.fn((ref: any, data: any) => {
  writeOccurred = true;
  return mockCompanyUpdate(ref, data);
});
const mockTransactionSet = vi.fn(() => {
  writeOccurred = true;
});
const mockRunTransaction = vi.fn(async (fn: any) => {
  writeOccurred = false;
  return await fn({ get: mockTransactionGet, update: mockTransactionUpdate, set: mockTransactionSet });
});

const mockBatchUpdate = vi.fn();
const mockBatchCommit = vi.fn();
const mockBatch = vi.fn(() => ({ update: mockBatchUpdate, commit: mockBatchCommit }));
const mockUsersGet = vi.fn();
const mockUsersWhere = vi.fn(() => ({ get: mockUsersGet }));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => {
      if (name === 'Companies') return { doc: mockCompanyDoc };
      if (name === 'Users') return { where: mockUsersWhere };
      return {};
    }),
    batch: () => mockBatch(),
    runTransaction: (fn: any) => mockRunTransaction(fn),
  },
}));

describe('Admin Companies Code API (PATCH /api/admin/companies/[code])', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writeOccurred = false;
    mockCompanyGet.mockResolvedValue({ exists: true, data: () => ({ company_name: 'Old Corp', ai_token_balance: 5000 }) });
    mockCompanyUpdate.mockResolvedValue({});
    mockBatchCommit.mockResolvedValue({});
    mockUsersGet.mockResolvedValue({ size: 2, docs: [{ ref: { id: 'u1' } }, { ref: { id: 'u2' } }] });
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'a1', email: 'a@cobil.kr', role: 'admin', sessionToken: 't', superAdmin: false });
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/admin/companies/COMP_01', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('1. 관리자 아님 (AUTH_MISSING / AUTH_FORBIDDEN) -> 401 / 403 & 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_MISSING: token required'));
    const res1 = await PATCH(createReq({ action: 'UPDATE', updates: { maxStaff: 10 } }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res1.status).toBe(401);
    expect(mockCompanyUpdate).not.toHaveBeenCalled();

    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_FORBIDDEN: not admin'));
    const res2 = await PATCH(createReq({ action: 'UPDATE', updates: { maxStaff: 10 } }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res2.status).toBe(403);
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
  });

  it('2. UPDATE: 허용 밖 필드 포함 시 400 & 쓰기 0회', async () => {
    const res = await PATCH(createReq({ action: 'UPDATE', updates: { forbidden_field: 'hack' } }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(400);
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
  });

  it('3. UPDATE: 허용된 필드는 정상 업데이트 200 & logAuditEvent 호출', async () => {
    const res = await PATCH(createReq({ action: 'UPDATE', updates: { maxStaff: 20 } }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    expect(mockCompanyUpdate).toHaveBeenCalledWith(expect.objectContaining({ maxStaff: 20 }));
    expect(logAuditEvent).toHaveBeenCalledWith('UPDATE_COMPANY', expect.anything(), expect.anything());
  });

  it('4. RENAME: 소속 사용자 및 회사 문서 배치 갱신 200', async () => {
    const res = await PATCH(createReq({ action: 'RENAME', company_name: 'New Corp' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.company_name).toBe('New Corp');
    expect(data.affectedUsers).toBe(2);
    expect(mockBatchUpdate).toHaveBeenCalledTimes(3);
    expect(mockBatchCommit).toHaveBeenCalled();
    expect(logAuditEvent).toHaveBeenCalledWith('RENAME_COMPANY', expect.anything(), expect.anything());
  });

  it('5. RENAME: 이름 누락 또는 100자 초과 시 400 & 쓰기 0회', async () => {
    const emptyRes = await PATCH(createReq({ action: 'RENAME', company_name: '   ' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(emptyRes.status).toBe(400);
    const longRes = await PATCH(createReq({ action: 'RENAME', company_name: 'A'.repeat(101) }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(longRes.status).toBe(400);
    expect(mockBatchCommit).not.toHaveBeenCalled();
  });

  it('6. GRANT_TOKENS: 0, 1.5, -5, 1000001 -> 400 & 쓰기 0회', async () => {
    for (const badAmount of [0, 1.5, -5, 1000001]) {
      const res = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: badAmount }), { params: Promise.resolve({ code: 'COMP_01' }) });
      expect(res.status).toBe(400);
      expect(mockCompanyUpdate).not.toHaveBeenCalled();
      expect(mockRunTransaction).not.toHaveBeenCalled();
    }
  });

  it('7. GRANT_TOKENS: 기존 300 + 500 지급 -> 800 (절대값 갱신 및 감사로그)', async () => {
    mockCompanyGet.mockResolvedValue({ exists: true, data: () => ({ company_name: 'Existing Corp', ai_token_balance: 300 }) });
    const res = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 500, idempotency_key: '77777777-7777-4777-8777-777777777777', reason: '보상' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, amount: 500, balance: 800 });
    expect(mockCompanyUpdate).toHaveBeenCalledWith(expect.anything(), { ai_token_balance: 800 });
    expect(logAuditEvent).toHaveBeenCalledWith('GRANT_AI_TOKENS', expect.anything(), expect.objectContaining({
      companyCode: 'COMP_01', amount: 500, beforeBalance: 300, afterBalance: 800,
    }));
  });

  it('8. GRANT_TOKENS: 필드 없는 회사 + 500 지급 -> 10500 (기본 10000 적용)', async () => {
    mockCompanyGet.mockResolvedValue({ exists: true, data: () => ({ company_name: 'No Field Corp' }) });
    const res = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 500, idempotency_key: '88888888-8888-4888-8888-888888888888', reason: '기본지급' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, amount: 500, balance: 10500 });
    expect(mockCompanyUpdate).toHaveBeenCalledWith(expect.anything(), { ai_token_balance: 10500 });
    expect(logAuditEvent).toHaveBeenCalledWith('GRANT_AI_TOKENS', expect.anything(), expect.objectContaining({
      companyCode: 'COMP_01', amount: 500, beforeBalance: 10000, afterBalance: 10500,
    }));
  });

  it('9. 존재하지 않는 회사 코드 -> 404 & 쓰기 0회', async () => {
    mockCompanyGet.mockResolvedValueOnce({ exists: false });
    const res = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 500 }), { params: Promise.resolve({ code: 'NON_EXISTENT' }) });
    expect(res.status).toBe(404);
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
    expect(mockRunTransaction).not.toHaveBeenCalled();
  });

  it('10. 쓰기 뒤 읽기 목 검증 (쓰기 후 get 시 throw) & 정상 트랜잭션 통과', async () => {
    await expect(mockRunTransaction(async (t: any) => { t.update({}, {}); await t.get({}); })).rejects.toThrow('Reads cannot follow writes');
    const res = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 1000, idempotency_key: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', reason: '트랜잭션 검증' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
  });

  it('11. aiTokenDefaults 단위 검증: currentAiTokenBalance & DEFAULT_AI_TOKEN_BALANCE', () => {
    expect(DEFAULT_AI_TOKEN_BALANCE).toBe(10000);
    expect(currentAiTokenBalance(undefined)).toBe(10000);
    expect(currentAiTokenBalance(null)).toBe(10000);
    expect(currentAiTokenBalance({})).toBe(10000);
    expect(currentAiTokenBalance({ ai_token_balance: 'invalid' })).toBe(10000);
    expect(currentAiTokenBalance({ ai_token_balance: NaN })).toBe(10000);
    expect(currentAiTokenBalance({ ai_token_balance: Infinity })).toBe(10000);
    expect(currentAiTokenBalance({ ai_token_balance: -Infinity })).toBe(10000);
    expect(currentAiTokenBalance({ ai_token_balance: 0 })).toBe(0);
    expect(currentAiTokenBalance({ ai_token_balance: 300 })).toBe(300);
    expect(currentAiTokenBalance({ ai_token_balance: 10500 })).toBe(10500);
  });

  it('12. GRANT_TOKENS: idempotency_key 누락 시 400 & 쓰기 0회', async () => {
    const res = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 500, reason: '키 없음' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('IDEMPOTENCY_KEY_REQUIRED');
    expect(mockCompanyUpdate).not.toHaveBeenCalled();
    expect(mockRunTransaction).not.toHaveBeenCalled();
  });
});
