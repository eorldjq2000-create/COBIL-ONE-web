import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';

const mockVerifyUser = vi.fn();
vi.mock('@/lib/api-auth', () => ({
  verifyUser: (...args: any[]) => mockVerifyUser(...args),
}));

const mockGetSignedUrl = vi.fn();
const mockFile = vi.fn((_path: string) => ({
  getSignedUrl: mockGetSignedUrl,
}));
vi.mock('@/lib/firebase-admin', () => ({
  getBackupBucket: vi.fn(() => ({
    file: mockFile,
  })),
}));

describe('GET /api/storage/offline-file', () => {
  const BASE_TIME = 1700000000000;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(BASE_TIME));
    mockVerifyUser.mockResolvedValue({
      status: 200,
      uid: 'UID-1',
      userData: { company_code: 'COMP-1' },
    });
    mockGetSignedUrl.mockResolvedValue(['https://signed.storage.example/signed-url']);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('① 같은 회사 새 경로 → 200, url, getSignedUrl 1회 정확한 인자, Cache-Control: no-store', async () => {
    const path = 'offline_uploads/COMP-1/UID-1/ACT-1_photo';
    const req = new NextRequest(`http://localhost/api/storage/offline-file?path=${encodeURIComponent(path)}`);
    const res = await GET(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ url: 'https://signed.storage.example/signed-url' });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(mockGetSignedUrl).toHaveBeenCalledTimes(1);
    expect(mockGetSignedUrl).toHaveBeenCalledWith({
      action: 'read',
      expires: BASE_TIME + 300000,
    });
  });

  it('② 옛 경로(uid 없음) 같은 회사 → 200', async () => {
    const path = 'offline_uploads/COMP-1/ACT-1_photo.jpg';
    const req = new NextRequest(`http://localhost/api/storage/offline-file?path=${encodeURIComponent(path)}`);
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(mockGetSignedUrl).toHaveBeenCalledTimes(1);
  });

  it('③ 같은 회사 다른 uid 경로 → 200 (uid 비교 안 함)', async () => {
    const path = 'offline_uploads/COMP-1/OTHER-UID/ACT-1_photo';
    const req = new NextRequest(`http://localhost/api/storage/offline-file?path=${encodeURIComponent(path)}`);
    const res = await GET(req);

    expect(res.status).toBe(200);
    expect(mockGetSignedUrl).toHaveBeenCalledTimes(1);
  });

  it('④ 다른 회사 경로 → 404 NOT_FOUND, 서명 호출 0', async () => {
    const path = 'offline_uploads/COMP-OTHER/UID-1/ACT-1_photo';
    const req = new NextRequest(`http://localhost/api/storage/offline-file?path=${encodeURIComponent(path)}`);
    const res = await GET(req);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'NOT_FOUND' });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(mockGetSignedUrl).toHaveBeenCalledTimes(0);
  });

  it('⑤ 비로그인(verifyUser 실패) → 401, 서명 호출 0', async () => {
    mockVerifyUser.mockResolvedValueOnce({ error: '인증 필요', status: 401 });
    const path = 'offline_uploads/COMP-1/UID-1/ACT-1_photo';
    const req = new NextRequest(`http://localhost/api/storage/offline-file?path=${encodeURIComponent(path)}`);
    const res = await GET(req);

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: '인증 필요' });
    expect(mockGetSignedUrl).toHaveBeenCalledTimes(0);
  });

  it('⑥ 거부 경로 7종 → 400 INVALID_PATH, 서명 호출 0, Cache-Control: no-store', async () => {
    const rejectedPaths = [
      'offline_uploads/../x/y',
      'offline_uploads/%2e%2e/UID/f',
      '/offline_uploads/COMP-1/UID-1/f',
      'companies/COMP-1/delivery-proofs/S/H/a.jpg',
      `offline_uploads/${'A'.repeat(64)}/${'B'.repeat(128)}/${'C'.repeat(91)}`,
      '',
      null,
    ];

    for (const p of rejectedPaths) {
      const url = p === null
        ? 'http://localhost/api/storage/offline-file'
        : `http://localhost/api/storage/offline-file?path=${encodeURIComponent(p)}`;
      const req = new NextRequest(url);
      const res = await GET(req);

      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ error: 'INVALID_PATH' });
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    }
    expect(mockGetSignedUrl).toHaveBeenCalledTimes(0);
  });

  it('⑦ 쿼리에 cc=OTHER·company_code=OTHER 를 붙여도 무시', async () => {
    const evilPath = 'offline_uploads/COMP-OTHER/UID-1/ACT-1_photo';
    const req = new NextRequest(
      `http://localhost/api/storage/offline-file?path=${encodeURIComponent(evilPath)}&cc=COMP-1&company_code=COMP-1`
    );
    const res = await GET(req);

    expect(res.status).toBe(404);
    expect(mockGetSignedUrl).toHaveBeenCalledTimes(0);
  });

  it('⑧ userData.company_code 빈 값·누락 → 401, 서명 호출 0', async () => {
    mockVerifyUser.mockResolvedValueOnce({
      status: 200,
      uid: 'UID-1',
      userData: { company_code: '' },
    });
    const path = 'offline_uploads/COMP-1/UID-1/ACT-1_photo';
    const req = new NextRequest(`http://localhost/api/storage/offline-file?path=${encodeURIComponent(path)}`);
    const res = await GET(req);

    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: 'Unauthorized' });
    expect(mockGetSignedUrl).toHaveBeenCalledTimes(0);
  });

  it('⑨ getSignedUrl 이 reject → 500, 응답 본문에 원문/경로 없음, 영구 주소 반환 0', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mockGetSignedUrl.mockRejectedValueOnce(new Error('GCS signing failure with internal secret detail'));

    const path = 'offline_uploads/COMP-1/UID-1/ACT-1_photo';
    const req = new NextRequest(`http://localhost/api/storage/offline-file?path=${encodeURIComponent(path)}`);
    const res = await GET(req);

    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('첨부 파일을 열 수 없습니다.');
    const raw = JSON.stringify(body);
    expect(raw).not.toContain('GCS signing failure');
    expect(raw).not.toContain('internal secret detail');
    expect(raw).not.toContain('offline_uploads');
    expect(raw).not.toContain('firebasestorage');
    expect(body.url).toBeUndefined();
    errorSpy.mockRestore();
  });

  it('⑩ 경계: 시각을 3개 값으로 바꿔 3회 호출해 매번 정확히 +300000', async () => {
    const testTimes = [1700000000000, 1715000000000, 1730000000000];
    const path = 'offline_uploads/COMP-1/UID-1/ACT-1_photo';

    for (const t of testTimes) {
      vi.setSystemTime(new Date(t));
      const req = new NextRequest(`http://localhost/api/storage/offline-file?path=${encodeURIComponent(path)}`);
      const res = await GET(req);
      expect(res.status).toBe(200);
      expect(mockGetSignedUrl).toHaveBeenLastCalledWith({
        action: 'read',
        expires: t + 300000,
      });
    }
    expect(mockGetSignedUrl).toHaveBeenCalledTimes(3);
  });
});
