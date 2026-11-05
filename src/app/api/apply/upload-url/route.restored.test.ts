import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getSignedUrl: vi.fn(),
  checkRateLimit: vi.fn(),
  jobDocGet: vi.fn(),
}));

vi.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl: mocks.getSignedUrl }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: () => ({
      doc: () => ({
        collection: () => ({
          doc: () => ({ get: mocks.jobDocGet }),
        }),
      }),
    }),
  }),
}));

import { POST } from './route';

function makeReq(body: any) {
  const payload: any = { ...body };
  if ('company_code' in payload) {
    // eslint-disable-next-line no-restricted-syntax -- API 요청 키 매핑
    payload['companyCode'] = payload.company_code;
    delete payload.company_code;
  }
  return new Request('http://localhost:3000/api/apply/upload-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

describe('POST /api/apply/upload-url (복원된 단언: 404, 403, OPEN 200, idempotencyKey 400)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.R2_PUBLIC_DOMAIN = 'https://pub-dummy.r2.dev';
    process.env.APPLY_HMAC_SECRET = 'test_secret_for_hmac_32_bytes_len!';
    mocks.checkRateLimit.mockResolvedValue({ success: true, limit: 30, remaining: 29, reset: Date.now() + 3600000 });
    mocks.jobDocGet.mockResolvedValue({ exists: true, data: () => ({ status: 'ACTIVE' }) });
    mocks.getSignedUrl.mockImplementation(async (_client: any, command: any) => {
      return `https://mock-upload.r2.cloudflarestorage.com/${command.input.Key}?presigned=true`;
    });
  });

  it('존재하지 않는 채용 공고(JobPostings 미존재) 요청 시 404 반환 및 서명 URL 발급 0회', async () => {
    mocks.jobDocGet.mockResolvedValueOnce({
      exists: false,
      data: () => undefined,
    });
    const res = await POST(makeReq({
      company_code: 'comp_test',
      jobId: 'non_existent_job',
      resumeFileName: 'dummy_resume.pdf',
      resumeContentType: 'application/pdf',
      resumeFileSize: 300 * 1024,
    }));
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error).toBe('JOB_NOT_FOUND');
    expect(mocks.getSignedUrl).toHaveBeenCalledTimes(0);
  });

  it('마감된 공고(status: CLOSED) 요청 시 403 반환 및 서명 URL 발급 0회', async () => {
    mocks.jobDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ status: 'CLOSED' }),
    });
    const res = await POST(makeReq({
      company_code: 'comp_test',
      jobId: 'closed_job',
      resumeFileName: 'dummy_resume.pdf',
      resumeContentType: 'application/pdf',
      resumeFileSize: 300 * 1024,
    }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('JOB_CLOSED');
    expect(mocks.getSignedUrl).toHaveBeenCalledTimes(0);
  });

  it('공고 상태가 OPEN인 경우 200 정상 발급', async () => {
    mocks.jobDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ status: 'OPEN' }),
    });
    const res = await POST(makeReq({
      company_code: 'comp_test',
      jobId: 'open_job',
      resumeFileName: 'dummy_resume.pdf',
      resumeContentType: 'application/pdf',
      resumeFileSize: 300 * 1024,
    }));
    expect(res.status).toBe(200);
    expect(mocks.getSignedUrl).toHaveBeenCalledTimes(1);
    const body = await res.json();
    expect(body.resumeToken).toBeDefined();
  });

  it('idempotencyKey 형식 오류(경로 조작 특수문자 등) 시 400 반환 및 서명 URL 발급 0회', async () => {
    const res = await POST(makeReq({
      company_code: 'comp_test',
      jobId: 'job_test_123',
      idempotencyKey: 'bad/key/with/slashes',
      resumeFileName: 'dummy_resume.pdf',
      resumeContentType: 'application/pdf',
      resumeFileSize: 300 * 1024,
    }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Invalid idempotencyKey format');
    expect(mocks.getSignedUrl).toHaveBeenCalledTimes(0);
  });
});
