import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  streamText: vi.fn(),
  createGoogleGenerativeAI: vi.fn(),
  consumeTokens: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@ai-sdk/google', () => ({ createGoogleGenerativeAI: mocks.createGoogleGenerativeAI.mockReturnValue(vi.fn()) }));
vi.mock('@/services/tokens/tokenLedger', () => ({ consumeTokens: mocks.consumeTokens }));
vi.mock('ai', () => ({
  streamText: mocks.streamText.mockResolvedValue({
    toTextStreamResponse: vi.fn().mockReturnValue(new Response('streamed text', { status: 200 })),
  }),
  tool: vi.fn((config) => config),
}));

import { POST } from './route';

describe('POST /api/ai/advanced (AI Governance: Cap & Masking)', () => {
  let mockDb: any;
  let logsList: any[];
  let shouldFailLogs: boolean;

  beforeEach(() => {
    vi.clearAllMocks();
    logsList = [];
    shouldFailLogs = false;

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-gov',
      userData: { company_code: 'COMP_GOV', role: 'ADMIN' },
    });

    const mockSystemConfigDoc = {
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ gemini: [{ status: 'ACTIVE', key: 'test-gemini-key' }] }),
      }),
    };

    const mockUserDoc = {
      get: vi.fn().mockResolvedValue({ data: () => ({ role: 'ADMIN', rank: '대표' }) }),
    };

    const mockAiPolicyDoc = {
      exists: true,
      data: () => ({ daily_token_cap_per_user: 1000 }),
      get: vi.fn().mockResolvedValue({
        exists: true,
        data: () => ({ daily_token_cap_per_user: 1000 }),
      }),
    };

    const mockLogsCollection = {
      where: vi.fn().mockReturnThis(),
      get: vi.fn(async () => {
        if (shouldFailLogs) {
          throw new Error('AiUsageLogs Query Failed');
        }
        return {
          docs: logsList.map((log, idx) => ({
            id: `log-${idx}`,
            data: () => log,
          })),
        };
      }),
    };

    mockDb = {
      collection: vi.fn((colName: string) => {
        if (colName === 'system_config') {
          return { doc: vi.fn().mockReturnValue(mockSystemConfigDoc) };
        }
        if (colName === 'Companies') {
          return {
            doc: vi.fn((_companyId: string) => ({
              collection: vi.fn((subCol: string) => {
                if (subCol === 'Users') return { doc: vi.fn().mockReturnValue(mockUserDoc) };
                if (subCol === 'Settings') return { doc: vi.fn().mockReturnValue(mockAiPolicyDoc) };
                if (subCol === 'AiUsageLogs') return mockLogsCollection;
                return { doc: vi.fn(), where: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ docs: [] }) };
              }),
            })),
          };
        }
        return { doc: vi.fn() };
      }),
    };

    mocks.getAdminDb.mockReturnValue(mockDb);
    mocks.consumeTokens.mockResolvedValue(undefined);
  });

  function makeReq(body: any) {
    return new NextRequest('http://localhost/api/ai/advanced', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  }

  it('한도 초과 → 429 반환 및 AI 모델 호출 0회, consumeTokens 0회', async () => {
    // 오늘 이미 995 토큰 사용 -> 995 + 10 = 1005 > 1000 한도 초과
    logsList = [{ tokens: 995, created_at: new Date() }];

    const req = makeReq({ prompt: '주민번호 900101-1234567 분석해줘' });
    const res = await POST(req);

    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toBe('DAILY_AI_CAP');
    expect(body.message).toContain('오늘 AI 사용 한도를 초과했습니다');

    expect(mocks.streamText).not.toHaveBeenCalled();
    expect(mocks.consumeTokens).not.toHaveBeenCalled();
  });

  it('정상 진행 → 모델에 전달된 텍스트에서 주민등록번호가 마스킹됨', async () => {
    logsList = [{ tokens: 100, created_at: new Date() }];

    const req = makeReq({
      prompt: '고객 주민번호는 900101-1234567 입니다.',
      systemPrompt: '관리자 880202-1357924 지침',
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(mocks.consumeTokens).toHaveBeenCalledTimes(1);
    expect(mocks.streamText).toHaveBeenCalledTimes(1);

    const streamCallArgs = mocks.streamText.mock.calls[0][0];
    expect(streamCallArgs.prompt).toBe('고객 주민번호는 900101-1****** 입니다.');
    expect(streamCallArgs.system).toBe('관리자 880202-1****** 지침');
  });

  it('한도 조회 실패 → 서비스 중단 없이 정상 진행', async () => {
    shouldFailLogs = true;

    const req = makeReq({ prompt: '질문입니다' });
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(mocks.consumeTokens).toHaveBeenCalledTimes(1);
    expect(mocks.streamText).toHaveBeenCalledTimes(1);
  });
});
