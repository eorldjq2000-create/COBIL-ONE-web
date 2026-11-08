import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  return {
    verifyUser: vi.fn(),
    getSignedUrl: vi.fn(),
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: vi.fn(),
  PutObjectCommand: vi.fn(),
}));
vi.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: mocks.getSignedUrl,
}));

import { POST } from './route';

describe('POST /api/assets/upload-url', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.R2_ACCESS_KEY_ID = 'mock-key';
    process.env.R2_SECRET_ACCESS_KEY = 'mock-secret';
    process.env.R2_ACCOUNT_ID = 'mock-account';
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-asset-1',
      userData: { role: 'staff', company_code: 'COMP-A' },
    });
    mocks.getSignedUrl.mockResolvedValue('https://r2.mock/signed-upload-url');
  });

  it('R2 환경변수가 누락된 경우 503을 반환하고 내부 값을 노출하지 않는다', async () => {
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
    delete process.env.R2_ACCOUNT_ID;

    const req = new NextRequest('http://localhost:3000/api/assets/upload-url', {
      method: 'POST',
      body: JSON.stringify({ fileName: 'test.png', fileType: 'image/png' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toContain('스토리지 설정이 완료되지 않았습니다');
    expect(body.error).not.toContain('R2_ACCESS_KEY_ID');
    expect(body.error).not.toContain('R2_SECRET_ACCESS_KEY');
    expect(body.error).not.toContain('R2_ACCOUNT_ID');
    expect(mocks.getSignedUrl).not.toHaveBeenCalled();
  });

  it('R2 환경변수가 전혀 없어도 모듈 import 시 throw 하지 않는다', async () => {
    delete process.env.R2_ACCESS_KEY_ID;
    delete process.env.R2_SECRET_ACCESS_KEY;
    delete process.env.R2_ACCOUNT_ID;

    await expect(import('./route')).resolves.toBeDefined();
  });

  it('미인증 요청 시 401 반환 및 presigned URL 발급 0건', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized', userData: null });
    const req = new NextRequest('http://localhost:3000/api/assets/upload-url', {
      method: 'POST',
      body: JSON.stringify({ fileName: 'test.png', fileType: 'image/png' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mocks.getSignedUrl).not.toHaveBeenCalled();
  });

  it('BUG: company_code 누락 시 401 대신 403 반환 (route.ts:33)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-asset-1', userData: { role: 'staff' } });
    const req = new NextRequest('http://localhost:3000/api/assets/upload-url', {
      method: 'POST',
      body: JSON.stringify({ fileName: 'test.png', fileType: 'image/png' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it('fileName 누락 시 400 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/assets/upload-url', {
      method: 'POST',
      body: JSON.stringify({ fileType: 'image/png' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('fileName is required');
    expect(mocks.getSignedUrl).not.toHaveBeenCalled();
  });

  it('테넌트 격리: body 에 타사 경로/company_code 를 주입해도 토큰의 회사코드 경로로만 강제 발급', async () => {
    const req = new NextRequest('http://localhost:3000/api/assets/upload-url', {
      method: 'POST',
      body: JSON.stringify({
        company_code: 'OTHER_COMP',
        fileName: 'invoice.pdf',
        fileType: 'application/pdf',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.key).toMatch(/^uploads\/COMP-A\/\d+_invoice\.pdf$/);
    expect(body.publicUrl).toContain('/uploads/COMP-A/');
  });

  it('정상 파일 정보 제공 시 200 및 presigned URL 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/assets/upload-url', {
      method: 'POST',
      body: JSON.stringify({ fileName: 'profile picture.png', fileType: 'image/png' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.uploadUrl).toBe('https://r2.mock/signed-upload-url');
    expect(body.key).toMatch(/^uploads\/COMP-A\/\d+_profile_picture\.png$/);
  });
});
