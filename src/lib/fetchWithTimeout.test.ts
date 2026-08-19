import { describe, it, expect, vi } from 'vitest';
import { fetchWithTimeout } from './fetchWithTimeout';

describe('fetchWithTimeout Utility', () => {
  it('성공적인 응답을 정상적으로 반환한다', async () => {
    const mockResponse = new Response(JSON.stringify({ success: true }), { status: 200 });
    vi.spyOn(global, 'fetch').mockResolvedValueOnce(mockResponse);

    const res = await fetchWithTimeout('https://api.example.com/data');
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
  });

  it('타임아웃 발생 시 AbortError/Timeout 에러를 발생시킨다', async () => {
    vi.spyOn(global, 'fetch').mockImplementationOnce(
      (_url, options) =>
        new Promise((_, reject) => {
          if (options?.signal) {
            options.signal.addEventListener('abort', () => {
              const err = new Error('The operation was aborted');
              err.name = 'AbortError';
              reject(err);
            });
          }
        })
    );

    await expect(fetchWithTimeout('https://api.example.com/slow', {}, 50)).rejects.toThrow(
      /\[HTTP_TIMEOUT\]/
    );
  });
});
