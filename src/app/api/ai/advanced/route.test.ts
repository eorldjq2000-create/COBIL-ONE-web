import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), streamText: vi.fn(), createGoogleGenerativeAI: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@ai-sdk/google', () => ({ createGoogleGenerativeAI: mocks.createGoogleGenerativeAI.mockReturnValue(vi.fn()) }));
vi.mock('ai', () => ({
  streamText: mocks.streamText.mockResolvedValue({
    toTextStreamResponse: vi.fn().mockReturnValue(new Response('streamed text', { status: 200 })),
  }),
  tool: vi.fn((config) => config),
}));

import { POST } from './route';

describe('POST /api/ai/advanced (SEC-6: 타사 AI 코인 차감 차단)', () => {
  let mockDb: any;
  let companiesDocCalls: string[];
  let usersDocCalls: string[];
  let transactionUpdates: Array<{ ref: any; data: any }>;
  let transactionSets: Array<{ ref: any; data: any }>;
  let journalEntriesMockDocs: any[];

  beforeEach(() => {
    vi.clearAllMocks();
    companiesDocCalls = []; usersDocCalls = []; transactionUpdates = []; transactionSets = []; journalEntriesMockDocs = [];

    const mockSystemConfigDoc = {
      get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ gemini: [{ status: 'ACTIVE', key: 'test-gemini-key' }] }) }),
    };

    const mockUserDoc = (uid: string) => ({
      get: vi.fn().mockResolvedValue({ data: () => ({ role: 'ADMIN', rank: '대표' }) }),
    });

    const mockCompDoc = (companyId: string) => ({
      companyId,
      collection: vi.fn((subCol: string) => {
        if (subCol === 'Users') {
          return { doc: vi.fn((uid: string) => { usersDocCalls.push(uid); return mockUserDoc(uid); }) };
        }
        if (subCol === 'AiUsageLogs') {
          return { doc: vi.fn((docId?: string) => ({ id: docId || 'mock-log-id', companyId, path: `Companies/${companyId}/AiUsageLogs/${docId || 'mock-log-id'}` })) };
        }
        if (subCol === 'CoinTransactions') {
          return { doc: vi.fn((docId?: string) => ({ id: docId || 'mock-tx-id', companyId, path: `Companies/${companyId}/CoinTransactions/${docId || 'mock-tx-id'}` })) };
        }
        if (subCol === 'JournalEntries') {
          return { where: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ docs: journalEntriesMockDocs, size: journalEntriesMockDocs.length }) };
        }
        return { where: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ docs: [], size: 0 }) };
      }),
    });

    mockDb = {
      collection: vi.fn((colName: string) => {
        if (colName === 'system_config') return { doc: vi.fn().mockReturnValue(mockSystemConfigDoc) };
        if (colName === 'Companies') {
          return { doc: vi.fn((id: string) => { companiesDocCalls.push(id); return mockCompDoc(id); }) };
        }
        return { doc: vi.fn() };
      }),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<void>) => {
        const tx = {
          get: vi.fn(async () => ({ exists: true, docs: [], data: () => ({ ai_token_balance: 100 }) })),
          update: vi.fn((ref: any, data: any) => { transactionUpdates.push({ ref, data }); }),
          set: vi.fn((ref: any, data: any) => { transactionSets.push({ ref, data }); }),
        };
        await cb(tx);
      }),
    };

    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  function makeReq(body: any) {
    return new NextRequest('http://localhost/api/ai/advanced', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
  }

  it('거부(부수효과 0회): A회사 사용자가 본문에 B회사 company_code 주입 시 B회사에 대한 update 0회 및 A회사 차감', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-a', userData: { company_code: 'COMPANY_A', role: 'ADMIN' },
    });

    const req = makeReq({ prompt: '안녕하세요', systemPrompt: '도우미', company_code: 'COMPANY_B', uid: 'user-b' });

    const res = await POST(req);
    expect(res.status).toBe(200);

    // B회사에 대한 Companies 문서 호출 및 update 호출 0회 검증
    expect(companiesDocCalls).not.toContain('COMPANY_B');
    expect(companiesDocCalls).toContain('COMPANY_A');
    expect(transactionUpdates.length).toBe(1);
    expect(transactionUpdates[0].ref.companyId).toBe('COMPANY_A');
    expect(transactionUpdates[0].data).toEqual({ ai_token_balance: 90 });

    // AiUsageLogs 및 CoinTransactions set 이 A회사 경로에만 존재하는지 단언 (B회사 set 0회)
    expect(transactionSets.some((s) => s.ref.companyId === 'COMPANY_B')).toBe(false);
    expect(transactionSets.length).toBe(2);
    expect(transactionSets.filter((s) => s.ref.path?.includes('AiUsageLogs')).length).toBe(1);
    expect(transactionSets.filter((s) => s.ref.path?.includes('CoinTransactions')).length).toBe(1);
    expect(transactionSets.every((s) => s.ref.companyId === 'COMPANY_A')).toBe(true);
    const usageLog = transactionSets.find((s) => s.ref.path?.includes('AiUsageLogs'));
    expect(usageLog?.ref.companyId).toBe('COMPANY_A');
    expect(usageLog?.data.feature).toBe('ai_advanced');
    expect(usageLog?.data.tokens).toBe(10);
    expect(usageLog?.data.uid).toBe('user-a');
    const coinTx = transactionSets.find((s) => s.ref.path?.includes('CoinTransactions'));
    expect(coinTx?.data.uid).toBe('user-a');
  });

  it('정상: 본문에 company_code 없이 호출 시 인증된 A회사 기준으로 처리', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-auth', userData: { company_code: 'COMPANY_A', role: 'ADMIN' } });
    const res = await POST(makeReq({ prompt: '매출 알려줘' }));
    expect(res.status).toBe(200);
    expect(companiesDocCalls).toContain('COMPANY_A');
    expect(transactionUpdates[0].ref.companyId).toBe('COMPANY_A');
    expect(transactionSets.length).toBe(2);
    expect(transactionSets.filter((s) => s.ref.path?.includes('AiUsageLogs')).length).toBe(1);
    expect(transactionSets.filter((s) => s.ref.path?.includes('CoinTransactions')).length).toBe(1);
    expect(transactionSets.every((s) => s.ref.companyId === 'COMPANY_A')).toBe(true);
  });

  it('변형 1: 존재하지 않는 회사코드(NON_EXISTENT) 본문 주입 -> 무시되고 인증된 A회사 기준 처리', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-123', userData: { company_code: 'COMPANY_A', role: 'ADMIN' } });
    const res = await POST(makeReq({ prompt: 'test', company_code: 'NON_EXISTENT_COMPANY' }));
    expect(res.status).toBe(200);
    expect(companiesDocCalls).not.toContain('NON_EXISTENT_COMPANY');
    expect(companiesDocCalls).toContain('COMPANY_A');
    expect(transactionSets.length).toBe(2);
    expect(transactionSets.filter((s) => s.ref.path?.includes('AiUsageLogs')).length).toBe(1);
    expect(transactionSets.filter((s) => s.ref.path?.includes('CoinTransactions')).length).toBe(1);
    expect(transactionSets.every((s) => s.ref.companyId === 'COMPANY_A')).toBe(true);
  });

  it('변형 2: 빈 문자열 company_code: "" 본문 주입 -> 무시되고 인증된 A회사 기준 처리', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-123', userData: { company_code: 'COMPANY_A', role: 'ADMIN' } });
    const res = await POST(makeReq({ prompt: 'test', company_code: '' }));
    expect(res.status).toBe(200);
    expect(companiesDocCalls).toContain('COMPANY_A');
    expect(transactionSets.length).toBe(2);
    expect(transactionSets.filter((s) => s.ref.path?.includes('AiUsageLogs')).length).toBe(1);
    expect(transactionSets.filter((s) => s.ref.path?.includes('CoinTransactions')).length).toBe(1);
    expect(transactionSets.every((s) => s.ref.companyId === 'COMPANY_A')).toBe(true);
  });

  it('변형 3: 다른 사람 uid 위조 본문 주입 -> 무시되고 authResult.uid 기준으로 사원 조회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'real-auth-user', userData: { company_code: 'COMPANY_A', role: 'ADMIN' } });
    const res = await POST(makeReq({ prompt: 'test', uid: 'evil-victim-user' }));
    expect(res.status).toBe(200);
    expect(usersDocCalls).not.toContain('evil-victim-user');
    expect(usersDocCalls).toContain('real-auth-user');
    expect(transactionSets.length).toBe(2);
    expect(transactionSets.filter((s) => s.ref.path?.includes('AiUsageLogs')).length).toBe(1);
    expect(transactionSets.filter((s) => s.ref.path?.includes('CoinTransactions')).length).toBe(1);
    expect(transactionSets.every((s) => s.ref.companyId === 'COMPANY_A')).toBe(true);
    expect(transactionSets.find((s) => s.ref.path?.includes('AiUsageLogs'))?.data.uid).toBe('real-auth-user');
  });

  it('매출 조회 도구: 401 대변 100만 + 반품 401 차변 10만 → 매출 90만', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-admin',
      userData: { company_code: 'COMPANY_A', role: 'ADMIN' },
    });

    journalEntriesMockDocs = [
      { id: '1', data: () => ({ status: 'POSTED', description: '상품 판매', lines: [{ account_code: '401', debit: 0, credit: 1000000 }] }) },
      { id: '2', data: () => ({ status: 'APPROVED', description: '반품 처리', lines: [{ account_code: '401', debit: 100000, credit: 0 }] }) },
      { id: '3', data: () => ({ status: 'DRAFT', description: '대기 전표', lines: [{ account_code: '401', debit: 0, credit: 500000 }] }) },
    ];

    await POST(makeReq({ prompt: '오늘 매출 알려줘' }));
    const salesTool = mocks.streamText.mock.calls[0][0].tools.get_today_sales;
    const res = JSON.parse(await salesTool.execute({ date: '2026-09-25' }));

    expect(res.total_sales).toBe(900000);
    expect(res.count).toBe(2);
    expect(res.entries).toEqual(['상품 판매 (1000000원)', '반품 처리 (-100000원)']);
  });

  it('회사 미존재 시 404 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-admin', userData: { company_code: 'COMPANY_NONE', role: 'ADMIN' } });
    mockDb.runTransaction.mockRejectedValueOnce({ code: 'COMPANY_NOT_FOUND' });
    const res = await POST(makeReq({ prompt: 'test' }));
    expect(res.status).toBe(404);
  });
});
