import { afterEach, describe, expect, it, vi } from 'vitest';
import { requestApprovalAiSummary } from '../ApprovalAiBriefingCard';

describe('requestApprovalAiSummary 로컬 설치형', () => {
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE;
  });

  it('로컬 AI 가 꺼져 있으면 서버를 부르지 않고 잠금 문구를 준다', async () => {
    process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE = 'true';
    const mockFetch = vi.fn();
    const res = await requestApprovalAiSummary({ content: '본문', apiFetchFn: mockFetch, t: (k: string) => `T:${k}` });
    expect(res.success).toBe(false);
    expect(res.errorMessage).toBe('T:local.integrations.firstLaunchLocked');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('로컬 AI 가 실행 중이면 /api/v2/local-ai 로 요약한다', async () => {
    process.env.NEXT_PUBLIC_COBIL_LOCAL_MODE = 'true';
    const mockFetch = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ reply: '세 줄 요약' }) });
    const res = await requestApprovalAiSummary({ content: '본문', docTitle: '제목', apiFetchFn: mockFetch, localAiReady: true });
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch.mock.calls[0][0]).toBe('/api/v2/local-ai');
    expect(res.success).toBe(true);
    expect(res.summary).toBe('세 줄 요약');
  });
});
