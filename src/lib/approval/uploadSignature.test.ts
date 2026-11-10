import { describe, it, expect, vi, beforeEach } from 'vitest';
import { uploadSignaturePng } from './uploadSignature';
import { v2Fetch } from '@/lib/v2/client';

vi.mock('@/lib/v2/client', () => ({
  v2Fetch: vi.fn(),
}));

describe('uploadSignaturePng', () => {
  const memberId = '11111111-1111-1111-1111-111111111111';
  // 1x1 transparent PNG
  const validPngDataUrl =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('(a) PNG data URL -> v2Fetch 순서 upload-intent -> PUT -> complete -> file_id 반환', async () => {
    const fileId = '22222222-2222-2222-2222-222222222222';
    const uploadUrl = 'https://storage.example.com/upload/sig-123';
    (v2Fetch as any)
      .mockResolvedValueOnce({ file_id: fileId, upload_url: uploadUrl }) // 1. upload-intent
      .mockResolvedValueOnce({}) // 2. PUT
      .mockResolvedValueOnce({ ok: true }); // 3. complete

    const result = await uploadSignaturePng(validPngDataUrl, memberId);

    expect(result).toBe(fileId);
    expect(v2Fetch).toHaveBeenCalledTimes(3);

    // 1. upload-intent
    const [path1, init1] = (v2Fetch as any).mock.calls[0];
    expect(path1).toBe('/api/v2/files/upload-intent');
    expect(init1.method).toBe('POST');
    const body1 = JSON.parse(init1.body);
    expect(body1).toMatchObject({
      original_name: 'signature.png',
      mime_type: 'image/png',
      owner_type: 'approval_signature',
      owner_id: memberId,
      purpose: 'signature',
    });
    expect(body1.size_bytes).toBeGreaterThan(0);
    expect(body1.sha256).toMatch(/^[0-9a-f]{64}$/);

    // 2. PUT
    const [path2, init2] = (v2Fetch as any).mock.calls[1];
    expect(path2).toContain(encodeURIComponent(uploadUrl));
    expect(init2.method).toBe('PUT');
    expect(init2.headers).toMatchObject({ 'Content-Type': 'application/octet-stream' });
    expect(init2.body).toBeInstanceOf(Uint8Array);

    // 3. complete
    const [path3, init3] = (v2Fetch as any).mock.calls[2];
    expect(path3).toBe(`/api/v2/files/${fileId}/complete`);
    expect(init3.method).toBe('POST');
  });

  it('(b) image/jpeg data URL -> 업로드 호출 0회, 오류', async () => {
    const jpegDataUrl = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP...';
    await expect(uploadSignaturePng(jpegDataUrl, memberId)).rejects.toThrow();
    expect(v2Fetch).toHaveBeenCalledTimes(0);
  });

  it('(c) 204801바이트 -> 업로드 호출 0회, 오류', async () => {
    // 204801 bytes of dummy PNG payload
    const rawBytes = new Uint8Array(204801);
    const base64Str = Buffer.from(rawBytes).toString('base64');
    const oversizePngDataUrl = `data:image/png;base64,${base64Str}`;

    await expect(uploadSignaturePng(oversizePngDataUrl, memberId)).rejects.toThrow();
    expect(v2Fetch).toHaveBeenCalledTimes(0);
  });

  it('(d) complete 실패 -> 오류(파일 id를 돌려주지 않는다)', async () => {
    const fileId = '22222222-2222-2222-2222-222222222222';
    const uploadUrl = '/api/v2/files/mock-upload';
    (v2Fetch as any)
      .mockResolvedValueOnce({ file_id: fileId, upload_url: uploadUrl })
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error('Complete failed (500)'));

    await expect(uploadSignaturePng(validPngDataUrl, memberId)).rejects.toThrow('Complete failed (500)');
    expect(v2Fetch).toHaveBeenCalledTimes(3);
  });
});
