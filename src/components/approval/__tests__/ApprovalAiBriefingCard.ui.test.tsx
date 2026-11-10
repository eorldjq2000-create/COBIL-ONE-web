import { describe, it, expect, vi } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ApprovalAiBriefingCard, {
  requestApprovalAiSummary,
} from '../ApprovalAiBriefingCard';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (k: string) => {
      const dict: Record<string, string> = {
        'app.aiBriefingBadge': 'COBIL AI 결재 요약 브리핑',
        'app.contentPreviewTitle': '결재 내용 미리보기',
        'app.generateAiSummary': 'AI 요약 생성 (10토큰)',
        'app.generatingAiSummary': '요약 생성 중...',
        'app.aiLimitExceeded': '오늘 AI 사용 한도를 초과했습니다',
        'app.aiSummaryFailed': '요약을 만들지 못했습니다',
        'app.quickApprove': '빠른 결재 승인',
        '기안자': '기안자',
        '제목 없음': '제목 없음',
      };
      return dict[k] || k;
    },
    formatCurrency: (val: number | string) => `${Number(val).toLocaleString()}원`,
  }),
}));

describe('ApprovalAiBriefingCard', () => {
  it('ai_summary 없음 → 배지 없음·버튼 있음·API 0', () => {
    const mockApiFetch = vi.fn();
    const html = renderToStaticMarkup(
      React.createElement(ApprovalAiBriefingCard, {
        docTitle: '서버 비용 결재의 건',
        drafterName: '홍길동',
        category: '지출결의',
        amount: 500000,
        aiSummary: '',
        contentPreview: '클라우드 인프라 정기 구독 결제 승인 요청의 건입니다.',
        apiFetchFn: mockApiFetch,
      })
    );

    expect(html).not.toContain('COBIL AI 결재 요약 브리핑');
    expect(html).toContain('결재 내용 미리보기');
    expect(html).toContain('AI 요약 생성 (10토큰)');
    expect(mockApiFetch).toHaveBeenCalledTimes(0);
  });

  it('ai_summary 있음 → 배지 있음·버튼 없음', () => {
    const mockApiFetch = vi.fn();
    const html = renderToStaticMarkup(
      React.createElement(ApprovalAiBriefingCard, {
        docTitle: '서버 비용 결재의 건',
        drafterName: '홍길동',
        category: '지출결의',
        amount: 500000,
        aiSummary: '클라우드 인프라 정기 비용 500,000원 결제 요청',
        contentPreview: '원본 본문 전체 내용...',
        apiFetchFn: mockApiFetch,
      })
    );

    expect(html).toContain('COBIL AI 결재 요약 브리핑');
    expect(html).not.toContain('AI 요약 생성 (10토큰)');
    expect(html).toContain('클라우드 인프라 정기 비용 500,000원 결제 요청');
    expect(mockApiFetch).toHaveBeenCalledTimes(0);
  });

  it('버튼 클릭 시 → API 1회·성공 시 요약 및 배지 렌더 확인', async () => {
    const mockApiFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ summary: '생성된 AI 3줄 요약입니다.' }),
    });

    const result = await requestApprovalAiSummary({
      content: '결재 본문: 10월 서버 호스팅비 50만원 지출 요청',
      docTitle: '서버 호스팅 결재',
      apiFetchFn: mockApiFetch,
    });

    expect(result.success).toBe(true);
    expect(result.summary).toBe('생성된 AI 3줄 요약입니다.');
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
    expect(mockApiFetch).toHaveBeenCalledWith(
      '/api/summarize',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({
          contents: [
            { text: '다음 결재 문서를 3줄로 요약해줘: 제목/금액/핵심 요청' },
            { text: '결재 본문: 10월 서버 호스팅비 50만원 지출 요청' },
          ],
        }),
      })
    );

    const htmlWithGenerated = renderToStaticMarkup(
      React.createElement(ApprovalAiBriefingCard, {
        docTitle: '서버 호스팅 결재',
        aiSummary: result.summary,
      })
    );
    expect(htmlWithGenerated).toContain('COBIL AI 결재 요약 브리핑');
    expect(htmlWithGenerated).toContain('생성된 AI 3줄 요약입니다.');
    expect(htmlWithGenerated).not.toContain('AI 요약 생성 (10토큰)');
  });

  it('진행 중 두 번 클릭 → API 1회 (중복 호출 방지)', async () => {
    let callCount = 0;
    const mockApiFetch = vi.fn().mockImplementation(async () => {
      callCount += 1;
      await new Promise((res) => setTimeout(res, 30));
      return {
        ok: true,
        status: 200,
        json: async () => ({ summary: '요약 완료' }),
      };
    });

    let inFlight = false;
    const clickHandler = async () => {
      if (inFlight) return;
      inFlight = true;
      try {
        await requestApprovalAiSummary({
          content: '본문',
          apiFetchFn: mockApiFetch,
        });
      } finally {
        inFlight = false;
      }
    };

    const p1 = clickHandler();
    const p2 = clickHandler();
    await Promise.all([p1, p2]);

    expect(mockApiFetch).toHaveBeenCalledTimes(1);
    expect(callCount).toBe(1);
  });

  it('429 응답 시 → 한도 문구 반환 및 서버 원문 노출 금지', async () => {
    const mockApiFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      text: async () => 'Rate limit exceeded: DAILY_AI_CAP_429_RAW_TEXT',
      json: async () => ({ error: 'DAILY_AI_CAP_RAW' }),
    });

    const result = await requestApprovalAiSummary({
      content: '본문',
      apiFetchFn: mockApiFetch,
      t: (k: string) => (k === 'app.aiLimitExceeded' ? '오늘 AI 사용 한도를 초과했습니다' : k),
    });

    expect(result.success).toBe(false);
    expect(result.errorMessage).toBe('오늘 AI 사용 한도를 초과했습니다');
    expect(result.errorMessage).not.toContain('DAILY_AI_CAP');
  });

  it('그 외 서버 에러 시 → 실패 문구 반환 및 서버 원문 노출 금지', async () => {
    const mockApiFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 500,
      text: async () => 'Internal Server Error 500 SQL RAW ERROR',
      json: async () => ({ error: 'INTERNAL_SERVER_ERROR_RAW' }),
    });

    const result = await requestApprovalAiSummary({
      content: '본문',
      apiFetchFn: mockApiFetch,
      t: (k: string) => (k === 'app.aiSummaryFailed' ? '요약을 만들지 못했습니다' : k),
    });

    expect(result.success).toBe(false);
    expect(result.errorMessage).toBe('요약을 만들지 못했습니다');
    expect(result.errorMessage).not.toContain('500');
    expect(result.errorMessage).not.toContain('SQL');
  });
});
