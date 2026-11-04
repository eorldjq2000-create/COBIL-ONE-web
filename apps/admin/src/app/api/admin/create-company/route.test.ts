import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { adminDb } from '@/lib/firebase-admin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: vi.fn(),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

const mockTransactionGet = vi.fn();
const mockTransactionSet = vi.fn();
const mockTransactionUpdate = vi.fn();
const mockRunTransaction = vi.fn(async (updateFunction: any) => {
  const transaction = {
    get: mockTransactionGet,
    set: mockTransactionSet,
    update: mockTransactionUpdate,
  };
  return await updateFunction(transaction);
});

const mockDoc = vi.fn((id: string) => ({
  id,
  collection: vi.fn((colName: string) => ({
    doc: vi.fn((subDocId?: string) => ({ id: subDocId || `${colName}_doc` })),
  })),
}));

const mockCollection = vi.fn((name: string) => ({
  doc: mockDoc,
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => mockCollection(name)),
    runTransaction: (fn: any) => mockRunTransaction(fn),
  },
}));

describe('Admin Create Company API (POST /api/admin/create-company)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_test_uid',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
      superAdmin: true,
    });
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/admin/create-company', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('1. 인증 실패 시 401 & 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_MISSING: token required'));
    const res = await POST(createReq({ userId: 'u1', companyName: 'Corp', companyCode: 'C1' }));
    expect(res.status).toBe(401);
    expect(mockRunTransaction).not.toHaveBeenCalled();
  });

  it('2. 필수 필드 누락 시 400 & 쓰기 0회', async () => {
    const res = await POST(createReq({ userId: 'u1', companyName: 'Corp' }));
    expect(res.status).toBe(400);
    expect(mockRunTransaction).not.toHaveBeenCalled();
  });

  it('3. 기존 회사 코드가 이미 존재하면 409 & 쓰기 0회', async () => {
    mockTransactionGet.mockResolvedValueOnce({ exists: true, data: () => ({ company_name: 'Existing' }) });
    const res = await POST(createReq({ userId: 'u1', companyName: 'New Corp', companyCode: 'EXISTING_CODE' }));
    expect(res.status).toBe(409);
    const data = await res.json();
    expect(data.error).toContain('already exists');
    expect(mockTransactionSet).not.toHaveBeenCalled();
    expect(mockTransactionUpdate).not.toHaveBeenCalled();
  });

  it('4. 새로운 회사 코드인 경우 성공 200 & transaction 쓰기 수행', async () => {
    mockTransactionGet.mockResolvedValueOnce({ exists: false });
    const res = await POST(createReq({ userId: 'u1', userEmail: 'u1@cobil.kr', companyName: 'Brand New Corp', companyCode: 'NEW_CODE' }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mockTransactionSet).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        company_name: 'Brand New Corp',
        ai_token_balance: 10000,
        token_lots_migrated_at: expect.anything(),
      })
    );
    expect(mockTransactionUpdate).toHaveBeenCalledTimes(1);
    expect(logAuditEvent).toHaveBeenCalledWith('CREATE_COMPANY', expect.anything(), expect.objectContaining({ companyCode: 'NEW_CODE' }));
  });

  it('5. 회사 생성 시 ai_token_balance 10000 기본값이 명시적으로 저장됨', async () => {
    mockTransactionGet.mockResolvedValueOnce({ exists: false });
    const res = await POST(createReq({ userId: 'u2', userEmail: 'u2@cobil.kr', companyName: 'Token Test Corp', companyCode: 'TOKEN_CORP' }));
    expect(res.status).toBe(200);
    expect(mockTransactionSet).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        ai_token_balance: 10000,
      })
    );
  });

  it('6. SIGNUP 묶음 10000 및 CoinTransactions 원장이 생성됨', async () => {
    mockTransactionGet.mockResolvedValueOnce({ exists: false });
    const res = await POST(createReq({ userId: 'u3', userEmail: 'u3@cobil.kr', companyName: 'Signup Lot Corp', companyCode: 'SIGNUP_CORP' }));
    expect(res.status).toBe(200);

    // SIGNUP lot doc verification
    expect(mockTransactionSet).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        kind: 'BONUS',
        source: 'SIGNUP',
        granted: 10000,
        remaining: 10000,
        status: 'ACTIVE',
      })
    );

    // CoinTransactions ledger verification
    expect(mockTransactionSet).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        type: 'SIGNUP',
        amount: 10000,
        status: 'COMPLETED',
        allocations: [{ lot_id: 'SIGNUP', kind: 'BONUS', amount: 10000 }],
        balance_after: 10000,
      })
    );
  });
});
