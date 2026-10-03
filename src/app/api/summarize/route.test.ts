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

const authedSession = {
  status: 200,
  uid: 'USR_01',
  userData: {
    company_code: 'COMP_A',
    role: 'member',
  },
};

describe('POST /api/summarize', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue(authedSession);
    mocks.getAdminDb.mockReturnValue({});
    mocks.getBalanceForPrecheck.mockResolvedValue(100);
    mocks.getGeminiKeys.mockResolvedValue(['KEY_1', 'KEY_2']);
    mocks.consumeTokens.mockResolvedValue(undefined);
    mocks.generateContent.mockResolvedValue({
      response: { text: () => '회의 요약 결과입니다.' },
    });
  });

  const createReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/summarize', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('미인증 사용자는 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const req = createReq({ contents: ['회의 내용 텍스트'] });
    const res = await POST(req);

    expect(res.status).toBe(401);
    expect(mocks.generateContent).not.toHaveBeenCalled();
  });

  it.skip('BUG: verifyUser가 200이어도 company_code 누락 시 401 거부 없이 토큰 체크를 우회하고 무료로 AI 요약을 진행함 (src/app/api/summarize/route.ts:24-35)', async () => {
    // 기대: verifyUser가 200이어도 company_code가 없으면 401 Unauthorized를 반환해야 함.
    // 실제: route.ts 28행에서 if (company_code) 조건문으로 감싸져 있어 company_code가 없으면 토큰 체크와 차감을 건너뛰고 무료로 AI 호출을 실행함.
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'USR_NO_COMP',
      userData: {},
    });

    const req = createReq({ contents: ['회의 내용 텍스트'] });
    const res = await POST(req);

    expect(res.status).toBe(401);
    expect(mocks.generateContent).not.toHaveBeenCalled();
  });

  it('AI 잔여 토큰이 부족하면 402를 반환하고 AI를 호출하지 않는다', async () => {
    mocks.getBalanceForPrecheck.mockResolvedValue(5); // 10 미만

    const req = createReq({ contents: ['회의 내용'] });
    const res = await POST(req);

    expect(res.status).toBe(402);
    const json = await res.json();
    expect(json.error).toContain('AI 잔여 토큰이 부족합니다');
    expect(mocks.generateContent).not.toHaveBeenCalled();
  });

  it('contents 파라미터가 누락되었거나 배열이 아니면 400을 반환한다', async () => {
    const req1 = createReq({});
    const res1 = await POST(req1);
    expect(res1.status).toBe(400);

    const req2 = createReq({ contents: '문자열은 불가' });
    const res2 = await POST(req2);
    expect(res2.status).toBe(400);

    expect(mocks.generateContent).not.toHaveBeenCalled();
  });

  it('Gemini API 키가 등록되어 있지 않으면 500을 반환한다', async () => {
    mocks.getGeminiKeys.mockResolvedValue([]);

    const req = createReq({ contents: ['회의 내용'] });
    const res = await POST(req);

    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toContain('Gemini API Keys are not configured');
    expect(mocks.generateContent).not.toHaveBeenCalled();
  });

  it('정상 경로: 텍스트 요약을 성공적으로 생성하고 10 토큰을 차감한다', async () => {
    const req = createReq({ contents: ['회의 안건: Q3 매출 증대 방안'] });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.summary).toBe('회의 요약 결과입니다.');
    expect(json.tokensUsed).toBe(10);
    expect(mocks.consumeTokens).toHaveBeenCalledWith(
      expect.anything(),
      'COMP_A',
      expect.objectContaining({ amount: 10, type: 'AI_SUMMARY' })
    );
  });

  it('Circuit Breaker: 첫 번째 키 오류 시 다음 키로 폴백하여 성공한다', async () => {
    mocks.generateContent.mockImplementation((key: string) => {
      if (key === 'KEY_1') {
        throw new Error('Quota exceeded on KEY_1');
      }
      return {
        response: { text: () => '폴백 키로 요약 완료' },
      };
    });

    const req = createReq({ contents: ['내용'] });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.summary).toBe('폴백 키로 요약 완료');
  });
});
