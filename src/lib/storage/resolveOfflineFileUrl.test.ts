import { describe, it, expect, vi } from 'vitest';
import { resolveOfflineFileUrl, type OfflineFileFetcher } from './resolveOfflineFileUrl';

describe('resolveOfflineFileUrl', () => {
  it('offline_uploads/... 경로 → fetcher 1회, 인코딩된 URL 호출 및 signed url 반환', async () => {
    const rawPath = 'offline_uploads/COMP-1/UID-1/ACT-1_photo';
    const mockFetcher = vi.fn<OfflineFileFetcher>().mockResolvedValue(
      new Response(JSON.stringify({ url: 'https://signed.url/file' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const result = await resolveOfflineFileUrl(rawPath, mockFetcher);

    expect(result).toBe('https://signed.url/file');
    expect(mockFetcher).toHaveBeenCalledTimes(1);
    expect(mockFetcher).toHaveBeenCalledWith(
      '/api/storage/offline-file?path=' + encodeURIComponent(rawPath)
    );
  });

  it('fetcher 응답 ok: false → null 반환', async () => {
    const rawPath = 'offline_uploads/COMP-1/UID-1/ACT-1_photo';
    const mockFetcher = vi.fn<OfflineFileFetcher>().mockResolvedValue(
      new Response(JSON.stringify({ error: 'NOT_FOUND' }), { status: 404 })
    );

    const result = await resolveOfflineFileUrl(rawPath, mockFetcher);

    expect(result).toBeNull();
    expect(mockFetcher).toHaveBeenCalledTimes(1);
  });

  it('응답 본문이 { url: 123 }, {}, null 등 비정상 값 → null 반환', async () => {
    const rawPath = 'offline_uploads/COMP-1/UID-1/ACT-1_photo';

    for (const body of [{ url: 123 }, {}, null]) {
      const mockFetcher = vi.fn<OfflineFileFetcher>().mockResolvedValue(
        new Response(JSON.stringify(body), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );
      const result = await resolveOfflineFileUrl(rawPath, mockFetcher);
      expect(result).toBeNull();
    }
  });

  it('https://firebasestorage.googleapis.com/... 옛 영구 주소 → 그대로 반환, fetcher 호출 0', async () => {
    const legacyUrl = 'https://firebasestorage.googleapis.com/v0/b/x/o/y?token=t';
    const mockFetcher = vi.fn<OfflineFileFetcher>();

    const result = await resolveOfflineFileUrl(legacyUrl, mockFetcher);

    expect(result).toBe(legacyUrl);
    expect(mockFetcher).toHaveBeenCalledTimes(0);
  });

  describe('거부 대상 입력 검증', () => {
    const invalidInputs = [
      'http://firebasestorage.googleapis.com/v0/b/x/o/y',
      'https://evil.example/photo.png',
      'data:image/png;base64,abc',
      'javascript:alert(1)',
      'offline_uploads/../x',
      '',
      null,
      undefined,
      12345,
    ];

    for (const input of invalidInputs) {
      it(`거부 입력: ${String(input)} → null, fetcher 0회`, async () => {
        const mockFetcher = vi.fn<OfflineFileFetcher>();
        const result = await resolveOfflineFileUrl(input, mockFetcher);
        expect(result).toBeNull();
        expect(mockFetcher).toHaveBeenCalledTimes(0);
      });
    }
  });

  it('fetcher 가 throw → 그대로 전파', async () => {
    const rawPath = 'offline_uploads/COMP-1/UID-1/ACT-1_photo';
    const networkError = new Error('Network failure');
    const mockFetcher = vi.fn<OfflineFileFetcher>().mockRejectedValue(networkError);

    await expect(resolveOfflineFileUrl(rawPath, mockFetcher)).rejects.toThrow('Network failure');
  });
});
