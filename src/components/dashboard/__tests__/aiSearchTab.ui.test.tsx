import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, render, screen, fireEvent, act, waitFor } from '@testing-library/react';
import { useAiSearchSubmit } from '../ai-search/useAiSearchSubmit';
import LocalAiResultView from '../LocalAiResultView';

vi.mock('@/contexts/LanguageContext', () => ({ useLanguage: () => ({ t: (str: string) => str }) }));

describe('AiSearchTab UI Tests (v2 Compliance & D-U7)', () => {
  let mockFetch: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockFetch = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const headers = (init?.headers || {}) as Record<string, string>;
      const method = (init?.method || 'GET').toUpperCase();
      const hasCompany = Boolean(headers['x-company-id'] || headers['X-Company-Id']);

      if (url === '/api/v2/ai/execute' && method === 'POST' && hasCompany) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            interaction_id: '11111111-1111-1111-1111-111111111111',
            model: 'gemini-1.5-pro',
            reply: '실시간 v2 AI 응답입니다.',
            content: '실시간 v2 AI 응답입니다.',
          }),
        };
      }
      if (url === '/api/v2/r/ai-feedbacks' && method === 'POST') {
        return {
          ok: true,
          status: 201,
          json: async () => ({ id: 'fb-1', interaction_id: '11111111-1111-1111-1111-111111111111', rating: 5 }),
        };
      }
      return { ok: false, status: 404, json: async () => ({ error: 'NOT_FOUND' }) };
    });
    global.fetch = mockFetch;
  });

  afterEach(() => { vi.restoreAllMocks(); });

  it('should submit AI prompt via POST /api/v2/ai/execute with Idempotency-Key', async () => {
    let capturedResponse = '';
    const setResponse = (text: string) => { capturedResponse = text; };
    const { result } = renderHook(() =>
      useAiSearchSubmit({
        searchQuery: '이번 달 매출 분석해줘',
        aiMode: 'advanced',
        isAiActive: true,
        isGenerating: false,
        isContextProcessing: false,
        systemPrompt: 'System Prompt Test',
        appUser: { company_code: 'COMP_01', uid: 'USER_01' },
        excelData: [],
        excelFileName: '',
        matchedShortcuts: [],
        setResponse,
        setIsGenerating: vi.fn(),
        buildAiContext: async () => '',
        askLocalAi: vi.fn(),
        onShortcutClick: vi.fn(),
      })
    );

    await act(async () => { await result.current(); });

    expect(mockFetch).toHaveBeenCalledWith('/api/v2/ai/execute', expect.objectContaining({ method: 'POST' }));
    const executeCall = mockFetch.mock.calls.find(([url]: [string]) => url === '/api/v2/ai/execute');
    expect(executeCall).toBeDefined();
    const requestHeaders = (executeCall?.[1]?.headers || {}) as Record<string, string>;
    const idemKey = requestHeaders['Idempotency-Key'] || requestHeaders['idempotency-key'];
    expect(idemKey).toBeDefined();
    expect(capturedResponse).toBe('실시간 v2 AI 응답입니다.');
  });

  it('should reuse Idempotency-Key on retry with same query and create new key on query change', async () => {
    const { result, rerender } = renderHook(
      ({ query }) =>
        useAiSearchSubmit({
          searchQuery: query,
          aiMode: 'advanced',
          isAiActive: true,
          isGenerating: false,
          isContextProcessing: false,
          systemPrompt: 'Prompt',
          appUser: { company_code: 'COMP_01', uid: 'USER_01' },
          excelData: [],
          excelFileName: '',
          matchedShortcuts: [],
          setResponse: vi.fn(),
          setIsGenerating: vi.fn(),
          buildAiContext: async () => '',
          askLocalAi: vi.fn(),
          onShortcutClick: vi.fn(),
        }),
      { initialProps: { query: '동일 질의 멱등키 유지 테스트' } }
    );

    await act(async () => { await result.current(); });
    const firstCall = mockFetch.mock.calls.filter(([url]: [string]) => url === '/api/v2/ai/execute');
    const firstIdemKey = (firstCall[0][1]?.headers as Record<string, string>)['Idempotency-Key'];

    await act(async () => { await result.current(); });
    const secondCall = mockFetch.mock.calls.filter(([url]: [string]) => url === '/api/v2/ai/execute');
    const secondIdemKey = (secondCall[1][1]?.headers as Record<string, string>)['Idempotency-Key'];
    expect(firstIdemKey).toBe(secondIdemKey);

    rerender({ query: '새로운 질의로 변경됨' });
    await act(async () => { await result.current(); });
    const thirdCall = mockFetch.mock.calls.filter(([url]: [string]) => url === '/api/v2/ai/execute');
    const thirdIdemKey = (thirdCall[2][1]?.headers as Record<string, string>)['Idempotency-Key'];
    expect(thirdIdemKey).not.toBe(firstIdemKey);
  });

  it('should submit feedback via POST /api/v2/r/ai-feedbacks with Idempotency-Key', async () => {
    render(
      <LocalAiResultView
        isGenerating={false}
        response="응답 테스트 내용"
        interactionId="11111111-1111-1111-1111-111111111111"
        searchQuery="테스트 질문"
      />
    );

    const thumbsUpBtn = screen.getByRole('button', { name: '👍' });
    await act(async () => { fireEvent.click(thumbsUpBtn); });

    await waitFor(() => {
      expect(mockFetch).toHaveBeenCalledWith('/api/v2/r/ai-feedbacks', expect.objectContaining({ method: 'POST' }));
    });

    const fbCall = mockFetch.mock.calls.find(([url]: [string]) => url === '/api/v2/r/ai-feedbacks');
    expect(fbCall).toBeDefined();
    const fbHeaders = (fbCall?.[1]?.headers || {}) as Record<string, string>;
    expect(fbHeaders['Idempotency-Key']).toBeDefined();
  });
});
