import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: vi.fn(),
}));

let writeOccurred = false, writesCount = 0;
const mockCompanyGet = vi.fn(), mockCompanyUpdate = vi.fn();
const mockLotGet = vi.fn(), mockLotSet = vi.fn(), mockLedgerGet = vi.fn(), mockLedgerSet = vi.fn(), mockActiveLotsGet = vi.fn();

const mockLotDoc = vi.fn(() => ({
  get: mockLotGet, set: vi.fn((d: any) => { writeOccurred = true; writesCount++; return mockLotSet(d); }),
}));
const mockLedgerDoc = vi.fn(() => ({
  id: 'mock_ledger_id', get: mockLedgerGet, set: vi.fn((d: any) => { writeOccurred = true; writesCount++; return mockLedgerSet(d); }),
}));
const mockCompanyDoc = vi.fn(() => ({
  get: mockCompanyGet, update: vi.fn((d: any) => { writeOccurred = true; writesCount++; return mockCompanyUpdate(d); }),
  collection: vi.fn((col: string) => (col === 'TokenLots' ? { doc: mockLotDoc, where: vi.fn(() => ({ get: mockActiveLotsGet })) } : col === 'CoinTransactions' ? { doc: mockLedgerDoc } : {})),
}));

const mockTransactionGet = vi.fn(async (ref: any) => {
  if (writeOccurred) throw new Error('Firestore Error: Reads cannot follow writes in a transaction.');
  return ref && typeof ref.get === 'function' ? ref.get() : { exists: false, data: () => ({}) };
});
const mockTransactionSet = vi.fn((ref: any, d: any) => {
  writeOccurred = true; writesCount++; return ref && typeof ref.set === 'function' ? ref.set(d) : mockLotSet(d);
});
const mockTransactionUpdate = vi.fn((ref: any, d: any) => {
  writeOccurred = true; writesCount++; return mockCompanyUpdate(d);
});
const mockRunTransaction = vi.fn(async (fn: any) => {
  writeOccurred = false; return await fn({ get: mockTransactionGet, set: mockTransactionSet, update: mockTransactionUpdate });
});

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => (name === 'Companies' ? { doc: mockCompanyDoc } : {})),
    runTransaction: (fn: any) => mockRunTransaction(fn),
  },
}));

describe('tokenActions (PATCH /api/admin/companies/[code] TokenLots & Contract Mode)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    writeOccurred = false; writesCount = 0;
    mockCompanyGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_name: 'Test Corp', ai_token_balance: 10000, token_lots_migrated_at: new Date(), token_contract_mode: 'STANDARD' }),
    });
    mockCompanyUpdate.mockResolvedValue({});
    mockLotGet.mockResolvedValue({ exists: false });
    mockLotSet.mockResolvedValue({});
    mockLedgerGet.mockResolvedValue({ exists: false });
    mockLedgerSet.mockResolvedValue({});
    mockActiveLotsGet.mockResolvedValue({ docs: [] });
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_1', email: 'admin@cobil.kr', role: 'admin', sessionToken: 'token', superAdmin: true });
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/admin/companies/COMP_01', {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });

  it('1. S8: GRANT_TOKENS 기본 BONUS/ADMIN_GRANT 12개월 만료 지급 & 원장/감사로그', async () => {
    mockActiveLotsGet.mockResolvedValue({ docs: [{ id: 'LOT_PREV', data: () => ({ remaining: 10000, status: 'ACTIVE' }) }] });
    const res = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 5000, idempotency_key: '11111111-1111-4111-8111-111111111111', reason: '보상' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.amount).toBe(5000);
    expect(body.balance).toBe(15000);
    expect(mockLotSet).toHaveBeenCalledWith(expect.objectContaining({ kind: 'BONUS', source: 'ADMIN_GRANT', granted: 5000 }));
    expect(mockLedgerSet).toHaveBeenCalledWith(expect.objectContaining({ type: 'GRANT', amount: 5000, balance_after: 15000 }));
    expect(logAuditEvent).toHaveBeenCalledWith('GRANT_AI_TOKENS', expect.anything(), expect.objectContaining({ amount: 5000, kind: 'BONUS' }));
  });

  it('2. CONTRACT 는 INVOICED 만 허용: STANDARD 모드 시 400 NOT_INVOICED & 쓰기 0회', async () => {
    mockCompanyGet.mockResolvedValue({ exists: true, data: () => ({ token_contract_mode: 'STANDARD', token_lots_migrated_at: new Date() }) });
    const res = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 20000, idempotency_key: '22222222-2222-4222-8222-222222222222', reason: '계약 시도', kind: 'CONTRACT' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('NOT_INVOICED');
    expect(writesCount).toBe(0);
  });

  it('3. CONTRACT 정상 지급: INVOICED 모드 회사에 PAID/CONTRACT 묶음 생성', async () => {
    mockCompanyGet.mockResolvedValue({ exists: true, data: () => ({ token_contract_mode: 'INVOICED', token_lots_migrated_at: new Date() }) });
    const res = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 50000, idempotency_key: '33333333-3333-4333-8333-333333333333', reason: '기업 연간 계약', kind: 'CONTRACT', paid_won: 550000, expires_on: '2027-12-31' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    expect(mockLotSet).toHaveBeenCalledWith(expect.objectContaining({ kind: 'PAID', source: 'CONTRACT', granted: 50000, paid_won: 550000 }));
  });

  it('4. SET_TOKEN_CONTRACT_MODE: superAdmin 아니면 403 & 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockResolvedValueOnce({ uid: 'sub_admin', email: 'sub@cobil.kr', role: 'admin', sessionToken: 't', superAdmin: false });
    const res = await PATCH(createReq({ action: 'SET_TOKEN_CONTRACT_MODE', mode: 'INVOICED', note: '계약' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(403);
    expect(writesCount).toBe(0);
  });

  it('5. SET_TOKEN_CONTRACT_MODE: superAdmin 인 경우 정상 200 & 필드 갱신', async () => {
    const res = await PATCH(createReq({ action: 'SET_TOKEN_CONTRACT_MODE', mode: 'INVOICED', note: '계약번호 #2026-0926' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    expect(mockCompanyUpdate).toHaveBeenCalledWith(expect.objectContaining({ token_contract_mode: 'INVOICED', token_contract_note: '계약번호 #2026-0926' }));
  });

  it('6. 레거시 회사 지급: token_lots_migrated_at 없으면 묶음 0 & 잔액+ & legacy: true 원장', async () => {
    mockCompanyGet.mockResolvedValue({ exists: true, data: () => ({ company_name: 'Legacy Corp', ai_token_balance: 5000 }) });
    const res = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 3000, idempotency_key: '44444444-4444-4444-8444-444444444444', reason: '레거시' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    expect((await res.json()).balance).toBe(8000);
    expect(mockLotSet).not.toHaveBeenCalled();
    expect(mockLedgerSet).toHaveBeenCalledWith(expect.objectContaining({ type: 'GRANT', legacy: true, allocations: [] }));
  });

  it('7. 같은 멱등키 재요청: 원장 문서가 이미 존재하면 duplicate: true & 쓰기 0회', async () => {
    mockLedgerGet.mockResolvedValueOnce({ exists: true, data: () => ({ remaining: 5000 }) });
    const res = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 5000, idempotency_key: '55555555-5555-4555-8555-555555555555', reason: '중복' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    expect((await res.json()).duplicate).toBe(true);
    expect(writesCount).toBe(0);
    expect(mockLotSet).not.toHaveBeenCalled();
  });

  it('8. idempotency_key 누락 시 400 IDEMPOTENCY_KEY_REQUIRED & 쓰기 0회', async () => {
    const res = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 5000, reason: '키 누락' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('IDEMPOTENCY_KEY_REQUIRED');
    expect(writesCount).toBe(0);
  });

  it('9. 레거시 회사에 같은 키 두 번: 잔액 1회만 증가 및 duplicate: true', async () => {
    mockCompanyGet.mockResolvedValue({ exists: true, data: () => ({ company_name: 'Legacy Corp', ai_token_balance: 5000 }) });
    mockLedgerGet.mockResolvedValueOnce({ exists: false });
    const key = '77777777-7777-4777-8777-777777777777';

    const res1 = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 2000, idempotency_key: key, reason: '레거시1' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res1.status).toBe(200);
    expect((await res1.json()).balance).toBe(7000);
    expect(mockLedgerDoc).toHaveBeenCalledWith(`GRANT_${key}`);
    const writesAfter1 = writesCount;

    mockLedgerGet.mockResolvedValueOnce({ exists: true, data: () => ({}) });
    mockCompanyGet.mockResolvedValue({ exists: true, data: () => ({ company_name: 'Legacy Corp', ai_token_balance: 7000 }) });

    const res2 = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 2000, idempotency_key: key, reason: '레거시2' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.duplicate).toBe(true);
    expect(body2.balance).toBe(7000);
    expect(writesCount).toBe(writesAfter1);
    expect(mockLedgerDoc).toHaveBeenCalledWith(`GRANT_${key}`);
  });

  it('10. 이관된 회사 지급: ai_token_balance 불일치 시에도 Σ 활성 묶음 remaining 합 + 새 지급액으로 잔액 계산', async () => {
    mockCompanyGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_name: 'Migrated Corp', ai_token_balance: 99999, token_lots_migrated_at: new Date(), token_contract_mode: 'STANDARD' }),
    });
    mockActiveLotsGet.mockResolvedValue({
      docs: [
        { id: 'LOT_A', data: () => ({ remaining: 2000, status: 'ACTIVE' }) },
        { id: 'LOT_B', data: () => ({ remaining: 3000, status: 'ACTIVE' }) },
      ],
    });

    const res = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 1000, idempotency_key: '88888888-8888-4888-8888-888888888888', reason: '시그마 검증' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.balance).toBe(6000);
    expect(mockCompanyUpdate).toHaveBeenCalledWith(expect.objectContaining({ ai_token_balance: 6000 }));
  });

  it('11. 이관 회사: 원장 없이 묶음 TokenLots/GRANT_{key} 만 있어도 duplicate: true & 쓰기 0회', async () => {
    const key = '99999999-9999-4999-8999-999999999999';
    mockCompanyGet.mockResolvedValue({
      exists: true,
      data: () => ({ company_name: 'Migrated Corp', ai_token_balance: 8000, token_lots_migrated_at: new Date() }),
    });
    mockLedgerGet.mockResolvedValueOnce({ exists: false });
    mockLotGet.mockResolvedValueOnce({ exists: true, data: () => ({ remaining: 2000 }) });

    const res = await PATCH(createReq({ action: 'GRANT_TOKENS', amount: 2000, idempotency_key: key, reason: '묶음중복' }), { params: Promise.resolve({ code: 'COMP_01' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.duplicate).toBe(true);
    expect(body.balance).toBe(8000);
    expect(writesCount).toBe(0);
    expect(mockLotDoc).toHaveBeenCalledWith(`GRANT_${key}`);
    expect(mockLedgerDoc).toHaveBeenCalledWith(`GRANT_${key}`);
  });
});
