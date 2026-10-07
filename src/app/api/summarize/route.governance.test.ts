import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  getGeminiKeys: vi.fn(),
  getBalanceForPrecheck: vi.fn(),
  consumeTokens: vi.fn(),
  generateContent: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/geminiKeys', () => ({ getGeminiKeys: mocks.getGeminiKeys }));
vi.mock('@/services/tokens/tokenPrecheck', () => ({ getBalanceForPrecheck: mocks.getBalanceForPrecheck }));
vi.mock('@/services/tokens/tokenLedger', () => ({ consumeTokens: mocks.consumeTokens }));

vi.mock('@google/generative-ai', () => {
  return {
    GoogleGenerativeAI: class {
      key: string;
      constructor(key: string) {
        this.key = key;
      }
      getGenerativeModel() {
        return {
          generateContent: (contents: any) => mocks.generateContent(this.key, contents),
        };
      }
    },
  };
});

import { POST } from './route';

describe('POST /api/summarize (AI Governance: Cap & Masking)', () => {
  let mockDb: any;
  let logsList: any[];
  let shouldFailLogs: boolean;

  beforeEach(() => {
    vi.clearAllMocks();
    logsList = [];
    shouldFailLogs = false;

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-sum-gov',
      userData: { company_code: 'COMP_SUM', role: 'member' },
    });
    mocks.getBalanceForPrecheck.mockResolvedValue(100);
    mocks.getGeminiKeys.mockResolvedValue(['TEST_KEY']);
    mocks.consumeTokens.mockResolvedValue(undefined);
    mocks.generateContent.mockResolvedValue({
      response: { text: () => '요약 결과입니다.' },
    });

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
        if (colName === 'Companies') {
          return {
            doc: vi.fn((_companyId: string) => ({
              collection: vi.fn((subCol: string) => {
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
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/summarize', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('한도 초과 → 429 반환 및 AI 모델 호출 0회, 차감 0회', async () => {
    logsList = [{ tokens: 995, created_at: new Date() }];

    const req = createReq({ contents: ['주민번호 900101-1234567 회의록 요약'] });
    const res = await POST(req);

    expect(res.status).toBe(429);
    const body = await res.json();
    expect(body.error).toBe('DAILY_AI_CAP');
    expect(body.message).toContain('오늘 AI 사용 한도를 초과했습니다');

    expect(mocks.generateContent).not.toHaveBeenCalled();
    expect(mocks.consumeTokens).not.toHaveBeenCalled();
  });

  it('정상 진행 → 모델에 전달된 contents 텍스트에서 주민등록번호가 마스킹됨', async () => {
    logsList = [{ tokens: 100, created_at: new Date() }];

    const req = createReq({
      contents: [
        '참석자: 홍길동 (주민번호: 900101-1234567)',
        { text: '보고자: 이영희 (주민번호: 950505-2345678)' },
        { role: 'user', parts: [{ text: '계좌: 110-123-456789' }] },
      ],
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(mocks.generateContent).toHaveBeenCalledTimes(1);
    expect(mocks.consumeTokens).toHaveBeenCalledTimes(1);

    const callArgs = mocks.generateContent.mock.calls[0][1];
    expect(callArgs[0]).toBe('참석자: 홍길동 (주민번호: 900101-1******)');
    expect(callArgs[1].text).toBe('보고자: 이영희 (주민번호: 950505-2******)');
    expect(callArgs[2].parts[0].text).toBe('계좌: ***-***-456789');
  });

  it('한도 조회 실패 → 서비스 중단 없이 정상 진행', async () => {
    shouldFailLogs = true;

    const req = createReq({ contents: ['일반 텍스트 요약'] });
    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(mocks.generateContent).toHaveBeenCalledTimes(1);
    expect(mocks.consumeTokens).toHaveBeenCalledTimes(1);
  });
});
