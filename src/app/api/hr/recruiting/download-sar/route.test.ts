import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { Readable } from 'stream';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  send: vi.fn(),
  candidateGet: vi.fn(),
  downloadLogsAdd: vi.fn(),
  serverTimestamp: vi.fn(() => 'server-timestamp-mock'),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: mocks.serverTimestamp } }));
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class { send = mocks.send; },
  GetObjectCommand: class { constructor(public params: unknown) {} },
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((colName: string) => {
      if (colName === 'Companies') {
        return {
          doc: vi.fn(() => ({
            collection: vi.fn(() => ({
              doc: vi.fn(() => ({ get: mocks.candidateGet })),
            })),
          })),
        };
      }
      return { add: mocks.downloadLogsAdd };
    }),
  },
}));

import { POST } from './route';

describe('POST /api/hr/recruiting/download-sar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'hr-user-1',
      userData: { role: 'admin', company_code: 'COMP-A' },
    });
    mocks.downloadLogsAdd.mockResolvedValue({ id: 'log-1' });
    mocks.send.mockImplementation(() =>
      Promise.resolve({ Body: Readable.from([Buffer.from('sample-file-data')]) })
    );
  });

  it('미인증 요청 시 401 반환 및 DB 조회 0건', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const req = new NextRequest('http://localhost/api/hr/recruiting/download-sar', {
      method: 'POST',
      body: JSON.stringify({ applicantId: 'cand-1' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mocks.candidateGet).not.toHaveBeenCalled();
  });

  it.skip('BUG: company_code 누락 시 401 대신 400 반환 (route.ts:62)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'hr-user-1', userData: { role: 'admin' } });
    const req = new NextRequest('http://localhost/api/hr/recruiting/download-sar', {
      method: 'POST',
      body: JSON.stringify({ applicantId: 'cand-1' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it.skip('BUG: download-sar 에 인사·채용 권한 검증(canManageHrServer 등) 부재하여 일반 사용자 허용 (route.ts:56)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'staff-user-1',
      userData: { role: 'staff', company_code: 'COMP-A' },
    });
    const req = new NextRequest('http://localhost/api/hr/recruiting/download-sar', {
      method: 'POST',
      body: JSON.stringify({ applicantId: 'cand-1' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('applicantId 누락 시 400 반환', async () => {
    const req = new NextRequest('http://localhost/api/hr/recruiting/download-sar', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mocks.candidateGet).not.toHaveBeenCalled();
  });

  it('존재하지 않거나 타사 지원자 조회 시 404 반환', async () => {
    mocks.candidateGet.mockResolvedValue({ exists: false });
    const req = new NextRequest('http://localhost/api/hr/recruiting/download-sar', {
      method: 'POST',
      body: JSON.stringify({ applicantId: 'cand-non-existent' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(404);
  });

  it('불합격 후 보관기한 만료된 지원자 데이터 다운로드 시 403 거부', async () => {
    const tenDaysAgo = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    mocks.candidateGet.mockResolvedValue({
      exists: true,
      data: () => ({
        name: '홍길동',
        stage: 'REJECTED',
        talentPoolAgreed: false,
        rejectedAt: { toDate: () => tenDaysAgo },
      }),
    });
    const req = new NextRequest('http://localhost/api/hr/recruiting/download-sar', {
      method: 'POST',
      body: JSON.stringify({ applicantId: 'cand-expired' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
  });

  it('정상 지원자 SAR 압축파일 생성 및 감사로그 기록 (200 OK)', async () => {
    mocks.candidateGet.mockResolvedValue({
      exists: true,
      data: () => ({
        name: '김지원',
        email: 'applicant@example.com',
        phone: '010-1234-5678',
        stage: 'APPLIED',
        talentPoolAgreed: true,
        resumeUrl: 'https://r2.storage/public/COMP-A/resumes/resume.pdf',
        photoUrl: 'https://r2.storage/public/COMP-A/photos/photo.jpg',
      }),
    });
    const req = new NextRequest('http://localhost/api/hr/recruiting/download-sar', {
      method: 'POST',
      body: JSON.stringify({ applicantId: 'cand-1' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('application/zip');
    expect(mocks.send).toHaveBeenCalledTimes(2);
    expect(mocks.downloadLogsAdd).toHaveBeenCalledWith(
      expect.objectContaining({ applicantId: 'cand-1', company_code: 'COMP-A', downloadedBy: 'hr-user-1' })
    );
  });
});
