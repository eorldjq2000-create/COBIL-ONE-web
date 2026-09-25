import { describe, it, expect, vi, beforeEach } from 'vitest';
import { addAiUsageLog, getKstMonth } from './aiUsageLog';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), getAdminDb: vi.fn(), getGeminiKeys: vi.fn().mockResolvedValue(['test-gemini-key']),
  streamText: vi.fn().mockResolvedValue({
    toTextStreamResponse: () => new Response('advanced response', { status: 200 }),
  }),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/geminiKeys', () => ({ getGeminiKeys: mocks.getGeminiKeys }));
vi.mock('@google/generative-ai', () => ({
  GoogleGenerativeAI: vi.fn(function () {
    return {
      getGenerativeModel: vi.fn(() => ({
        generateContent: vi.fn().mockResolvedValue({ response: { text: () => '요약된 내용' } }),
      })),
    };
  }),
}));
vi.mock('@ai-sdk/google', () => ({ createGoogleGenerativeAI: vi.fn().mockReturnValue(vi.fn()) }));
vi.mock('ai', () => ({ streamText: mocks.streamText, tool: vi.fn((c) => c) }));

import { POST as summarizePost } from '@/app/api/summarize/route';
import { POST as advancedPost } from '@/app/api/ai/advanced/route';

describe('aiUsageLog unit & deduction points tests', () => {
  it('KST 월 경계 계산: 2026-01-31T15:00Z -> 2026-02, 2026-01-31T14:59Z -> 2026-01', () => {
    expect(getKstMonth(new Date('2026-01-31T15:00:00Z'))).toBe('2026-02');
    expect(getKstMonth(new Date('2026-01-31T14:59:59Z'))).toBe('2026-01');
  });

  it('addAiUsageLog: 필드 규격, KST month, meta 정제 검증', () => {
    const mockWriter = { set: vi.fn() };
    const mockDoc = { id: 'mock-log-1' };
    const mockCol = { doc: vi.fn().mockReturnValue(mockDoc) };
    const mockCompRef = { collection: vi.fn().mockReturnValue(mockCol) };

    const logId = addAiUsageLog(mockWriter, mockCompRef, {
      feature: 'summarize',
      tokens: 10,
      uid: 'user-1',
      meta: { safeKey: 'safeVal', prompt: '비밀 프롬프트' },
      now: new Date('2026-01-31T15:00:00Z'),
    });

    expect(logId).toBe('mock-log-1');
    expect(mockWriter.set).toHaveBeenCalledTimes(1);
    const [savedRef, savedData] = mockWriter.set.mock.calls[0];
    expect(savedRef).toBe(mockDoc);
    expect(savedData.feature).toBe('summarize');
    expect(savedData.tokens).toBe(10);
    expect(savedData.uid).toBe('user-1');
    expect(savedData.month).toBe('2026-02');
    expect(savedData.meta).toEqual({ safeKey: 'safeVal' });
  });

  it('addAiUsageLog: 환불 음수 토큰 기록 지원', () => {
    const mockWriter = { set: vi.fn() };
    const mockCompRef = { collection: vi.fn().mockReturnValue({ doc: () => ({ id: 'r1' }) }) };
    addAiUsageLog(mockWriter, mockCompRef, {
      feature: 'card_ocr',
      tokens: -10,
      uid: 'user-2',
      meta: { status: 'REFUND' },
    });
    expect(mockWriter.set).toHaveBeenCalledTimes(1);
    expect(mockWriter.set.mock.calls[0][1].tokens).toBe(-10);
  });

  it('addAiUsageLog: 잘못된 인자(writer 없음, companyRef 없음, 필수 필드 누락) 시 예외 발생', () => {
    const validWriter = { set: vi.fn() };
    const validCompRef = { collection: vi.fn().mockReturnValue({ doc: () => ({ id: 'doc-1' }) }) };
    const validParams = { feature: 'summarize' as const, tokens: 10, uid: 'user-1' };

    expect(() => addAiUsageLog(null as any, validCompRef, validParams)).toThrowError();
    expect(() => addAiUsageLog({} as any, validCompRef, validParams)).toThrowError();
    expect(() => addAiUsageLog(validWriter, null as any, validParams)).toThrowError();
    expect(() => addAiUsageLog(validWriter, {} as any, validParams)).toThrowError();
    expect(() => addAiUsageLog(validWriter, validCompRef, null as any)).toThrowError();
    expect(() => addAiUsageLog(validWriter, validCompRef, { ...validParams, feature: '' as any })).toThrowError();
    expect(() => addAiUsageLog(validWriter, validCompRef, { ...validParams, tokens: 'invalid' as any })).toThrowError();
    expect(() => addAiUsageLog(validWriter, validCompRef, { ...validParams, uid: '' })).toThrowError();
  });

  describe('차감 지점 검증 (summarize & ai/advanced)', () => {
    let mockTx: any;
    let compBalance: number;

    beforeEach(() => {
      vi.clearAllMocks();
      compBalance = 10000;
      mocks.verifyUser.mockResolvedValue({
        status: 200,
        uid: 'user-test',
        userData: { company_code: 'COMP_A', role: 'ADMIN', rank: '대표' },
      });

      mockTx = {
        get: vi.fn(async () => ({
          exists: true, docs: [], size: 0,
          data: () => ({ ai_token_balance: compBalance, role: 'ADMIN', rank: '대표' }),
        })),
        update: vi.fn(),
        set: vi.fn(),
      };

      mocks.getAdminDb.mockReturnValue({
        collection: vi.fn((colName: string) => ({
          doc: vi.fn((docId: string) => ({
            id: docId,
            get: vi.fn().mockResolvedValue({
              exists: true,
              data: () => ({ ai_token_balance: compBalance, role: 'ADMIN', rank: '대표' }),
            }),
            collection: vi.fn((subCol: string) => ({
              doc: vi.fn((subId?: string) => ({
                id: subId || 'subdoc',
                get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ role: 'ADMIN', rank: '대표' }) }),
              })),
              where: vi.fn().mockReturnValue({
                get: vi.fn().mockResolvedValue({ docs: [], size: 0 }),
              }),
            })),
          })),
        })),
        runTransaction: vi.fn(async (cb: any) => cb(mockTx)),
      });
    });

    it('summarize: 잔액 부족 시 402 반환 및 쓰기 0회', async () => {
      compBalance = 5;
      const req = new NextRequest('http://localhost/api/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: ['텍스트'] }),
      });
      const res = await summarizePost(req);
      expect(res.status).toBe(402);
      expect(mockTx.update).not.toHaveBeenCalled();
      expect(mockTx.set).not.toHaveBeenCalled();
    });

    it('summarize: 성공 시 10토큰 차감 및 로그 1회 기록', async () => {
      compBalance = 100;
      const req = new NextRequest('http://localhost/api/summarize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contents: ['텍스트'] }),
      });
      const res = await summarizePost(req);
      expect(res.status).toBe(200);
      expect(mockTx.update).toHaveBeenCalledTimes(1);
      expect(mockTx.update).toHaveBeenCalledWith(expect.anything(), { ai_token_balance: 90 });
      expect(mockTx.set).toHaveBeenCalledTimes(2);
      const usageLog = mockTx.set.mock.calls.find((c: any) => c[1]?.feature === 'summarize');
      expect(usageLog?.[1].tokens).toBe(10);
      const coinTx = mockTx.set.mock.calls.find((c: any) => c[1]?.type === 'AI_SUMMARY');
      expect(coinTx?.[1].amount).toBe(-10);
    });

    it('ai/advanced: 잔액 부족 시 402 반환 및 쓰기 0회', async () => {
      compBalance = 0;
      const req = new NextRequest('http://localhost/api/ai/advanced', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'test' }),
      });
      const res = await advancedPost(req);
      expect(res.status).toBe(402);
      expect(mockTx.update).not.toHaveBeenCalled();
      expect(mockTx.set).not.toHaveBeenCalled();
    });

    it('ai/advanced: 잔액 충분 시 10토큰 차감 및 로그 1회 기록', async () => {
      compBalance = 100;
      const req = new NextRequest('http://localhost/api/ai/advanced', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: 'test' }),
      });
      const res = await advancedPost(req);
      expect(res.status).toBe(200);
      expect(mockTx.update).toHaveBeenCalledTimes(1);
      expect(mockTx.update).toHaveBeenCalledWith(expect.anything(), { ai_token_balance: 90 });
      expect(mockTx.set).toHaveBeenCalledTimes(2);
      const usageLog = mockTx.set.mock.calls.find((c: any) => c[1]?.feature === 'ai_advanced');
      expect(usageLog?.[1].tokens).toBe(10);
      const coinTx = mockTx.set.mock.calls.find((c: any) => c[1]?.type === 'AI_ADVANCED');
      expect(coinTx?.[1].amount).toBe(-10);
    });
  });
});
