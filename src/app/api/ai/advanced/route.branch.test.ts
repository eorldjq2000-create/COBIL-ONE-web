import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let capturedTools: any = null;

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  streamText: vi.fn(),
  createGoogleGenerativeAI: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/ai/dailyCap', () => ({ assertDailyAiCap: vi.fn().mockResolvedValue({ ok: true }) }));
vi.mock('@/services/tokens/tokenLedger', () => ({ consumeTokens: vi.fn().mockResolvedValue({ success: true }) }));
vi.mock('@ai-sdk/google', () => ({ createGoogleGenerativeAI: mocks.createGoogleGenerativeAI.mockReturnValue(vi.fn()) }));
vi.mock('ai', () => ({
  streamText: mocks.streamText.mockImplementation(async (config: any) => {
    capturedTools = config.tools;
    return {
      toTextStreamResponse: vi.fn().mockReturnValue(new Response('streamed text', { status: 200 })),
    };
  }),
  tool: vi.fn((config) => config),
}));

import { POST } from './route';

describe('POST /api/ai/advanced branch isolation (BRF2)', () => {
  const cc = 'COMP_TEST';
  let companyGetCount = 0;
  let companyData: any = {};
  let journalEntriesList: any[] = [];
  let mockDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    capturedTools = null;
    companyGetCount = 0;
    process.env.GEMINI_API_KEY = 'test-key';

    journalEntriesList = [
      { id: 'j1', date: '2026-06-15', status: 'POSTED', branch_uid: 'B1', description: '매출1', lines: [{ account_code: '401', credit: 100000, debit: 0 }] },
      { id: 'j2', date: '2026-06-15', status: 'POSTED', branch_uid: 'B2', description: '매출2', lines: [{ account_code: '401', credit: 200000, debit: 0 }] },
      { id: 'j3', date: '2026-06-15', status: 'POSTED', branch_uid: '공통', description: '매출3', lines: [{ account_code: '401', credit: 300000, debit: 0 }] },
      { id: 'j4', date: '2026-06-15', status: 'POSTED', description: '매출4', lines: [{ account_code: '401', credit: 400000, debit: 0 }] }, // 필드 없음
    ];

    mockDb = {
      collection: vi.fn((colName: string) => {
        if (colName === 'system_config') {
          return { doc: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ exists: false }) })) };
        }
        if (colName === 'Companies') {
          return {
            doc: vi.fn((docCc: string) => ({
              get: vi.fn(async () => {
                companyGetCount++;
                return { exists: true, data: () => ({ tokens: 1000, ...companyData }) };
              }),
              collection: vi.fn((subCol: string) => {
                if (subCol === 'Users') {
                  return {
                    doc: vi.fn(() => ({
                      get: vi.fn().mockResolvedValue({
                        exists: true,
                        data: () => ({ role: 'ADMIN', rank: '대표' }),
                      }),
                    })),
                  };
                }
                if (subCol === 'JournalEntries') {
                  return {
                    where: vi.fn(() => ({
                      get: vi.fn().mockResolvedValue({
                        docs: journalEntriesList.map((d) => ({ id: d.id, data: () => d })),
                      }),
                    })),
                  };
                }
                return {
                  doc: vi.fn(() => ({
                    get: vi.fn().mockResolvedValue({ exists: false }),
                    set: vi.fn().mockResolvedValue({}),
                  })),
                  where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
                };
              }),
            })),
          };
        }
        return {};
      }),
      runTransaction: vi.fn(async (cb: any) => {
        const tx = {
          get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ tokens: 1000, balance: 1000 }) }),
          update: vi.fn(),
          set: vi.fn(),
        };
        return cb(tx);
      }),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);
  });

  const makeReq = () =>
    new NextRequest('http://localhost/api/ai/advanced', {
      method: 'POST',
      body: JSON.stringify({ prompt: '오늘 매출 알려줘' }),
    });

  it('(a) off·지점 직원 → 응답 = 변경 전과 동일 (픽스처 B1, B2, 필드 없음 문서 포함)', async () => {
    companyData = { branch_isolation: false };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: cc, role: 'staff', branch_uid: 'B1' },
    });

    const res = await POST(makeReq());
    expect(res.status).toBe(200);
    expect(capturedTools).toBeDefined();

    const resultStr = await capturedTools.get_today_sales.execute({ date: '2026-06-15' });
    const result = JSON.parse(resultStr);
    expect(result.total_sales).toBe(1000000);
    expect(result.count).toBe(4);
  });

  it('(b) on·B1 → B1+공통, 필드 없음 제외', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: cc, role: 'staff', branch_uid: 'B1' },
    });

    const res = await POST(makeReq());
    expect(res.status).toBe(200);
    expect(capturedTools).toBeDefined();

    const resultStr = await capturedTools.get_today_sales.execute({ date: '2026-06-15' });
    const result = JSON.parse(resultStr);
    // B1 (100000) + 공통 (300000) = 400000
    expect(result.total_sales).toBe(400000);
    expect(result.count).toBe(2);
  });

  it('(c) on·이사·master → 전부 조회', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_master',
      userData: { company_code: cc, role: 'master', branch_uid: 'B1' },
    });

    const res = await POST(makeReq());
    expect(res.status).toBe(200);
    expect(capturedTools).toBeDefined();

    const resultStr = await capturedTools.get_today_sales.execute({ date: '2026-06-15' });
    const result = JSON.parse(resultStr);
    expect(result.total_sales).toBe(1000000);
    expect(result.count).toBe(4);
  });

  it('(d) Companies 읽기 1회', async () => {
    companyData = { branch_isolation: true };
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u_b1',
      userData: { company_code: cc, role: 'staff', branch_uid: 'B1' },
    });

    const res = await POST(makeReq());
    expect(res.status).toBe(200);
    expect(companyGetCount).toBe(1);
  });
});
