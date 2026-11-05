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
    // eslint-disable-next-line no-restricted-syntax -- API 요청 페이로드 기존 키 companyCode
    payload['companyCode'] = payload.company_code;
    delete payload.company_code;
  }
  return new Request('http://localhost:3000/api/apply/upload-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

describe('POST /api/apply/upload-url', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
    process.env.R2_PUBLIC_DOMAIN = 'https://pub-dummy.r2.dev';
    mocks.checkRateLimit.mockResolvedValue({ success: true, limit: 30, remaining: 29, reset: Date.now() + 3600000 });
    mocks.jobDocGet.mockResolvedValue({ exists: true, data: () => ({ status: 'ACTIVE' }) });
    mocks.getSignedUrl.mockImplementation(async (_client: any, command: any) => {
      return `https://mock-upload.r2.cloudflarestorage.com/${command.input.Key}?presigned=true`;
    });
  });

  it('🔴 시험 1: resumeFileName: "../../../etc/passwd" - Key에 ..가 없고 정제된 파일명 사용', async () => {
    const res = await POST(makeReq({ company_code: 'comp_test', jobId: 'job_test_123', resumeFileName: '../../../etc/passwd', resumeContentType: 'application/pdf' }));
    expect(res.status).toBe(200);
    expect(mocks.getSignedUrl).toHaveBeenCalledTimes(1);
    const key = mocks.getSignedUrl.mock.calls[0][1].input.Key;
    expect(key).not.toContain('..');
    expect(key).toContain('passwd');
  });

  it('🔴 시험 2: resumeFileName: "..\\..\\win.ini" - 윈도우 백슬래시 구분자도 Key에 ..가 없어야 함', async () => {
    const res = await POST(makeReq({ company_code: 'comp_test', jobId: 'job_test_123', resumeFileName: '..\\..\\win.ini', resumeContentType: 'application/pdf' }));
    expect(res.status).toBe(200);
    expect(mocks.getSignedUrl).toHaveBeenCalledTimes(1);
    const key = mocks.getSignedUrl.mock.calls[0][1].input.Key;
    expect(key).not.toContain('..');
    expect(key).toContain('win.ini');
  });

  it('🔴 시험 3: company_code에 경로 조작 문자열("a/../b") 포함 시 400 반환', async () => {
    const res = await POST(makeReq({ company_code: 'a/../b', jobId: 'job_test_123', resumeFileName: 'dummy_resume.pdf', resumeContentType: 'application/pdf' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Invalid company code or job ID format');
    expect(mocks.getSignedUrl).toHaveBeenCalledTimes(0);
  });

  it('🔴 시험 4: resumeContentType이 허용되지 않은 타입("text/html")이면 400 및 서명 URL 발급 0회', async () => {
    const res = await POST(makeReq({ company_code: 'comp_test', jobId: 'job_test_123', resumeFileName: 'dummy_resume.pdf', resumeContentType: 'text/html' }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('application/pdf');
    expect(body.error).not.toContain('text/html');
    expect(mocks.getSignedUrl).toHaveBeenCalledTimes(0);
  });

  it('시험 5: 허용된 타입("application/pdf")이면 정상 발급', async () => {
    const res = await POST(makeReq({ company_code: 'comp_test', jobId: 'job_test_123', resumeFileName: 'dummy_resume.pdf', resumeContentType: 'application/pdf' }));
    expect(res.status).toBe(200);
    expect(mocks.getSignedUrl).toHaveBeenCalledTimes(1);
  });

  it('🔴 시험 6: R2_PUBLIC_DOMAIN 미설정 시 503 반환 및 서명 URL 발급 0회', async () => {
    delete process.env.R2_PUBLIC_DOMAIN;
    const res = await POST(makeReq({ company_code: 'comp_test', jobId: 'job_test_123', resumeFileName: 'dummy_resume.pdf', resumeContentType: 'application/pdf' }));
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error).toContain('R2_PUBLIC_DOMAIN');
    expect(mocks.getSignedUrl).toHaveBeenCalledTimes(0);
  });

  it('시험 7: 레이트리밋 초과 시 429 반환 및 서명 URL 발급 0회', async () => {
    mocks.checkRateLimit.mockResolvedValueOnce({ success: false, limit: 30, remaining: 0, reset: Date.now() + 3600000 });
    const res = await POST(makeReq({ company_code: 'comp_test', jobId: 'job_test_123', resumeFileName: 'dummy_resume.pdf', resumeContentType: 'application/pdf' }));
    expect(res.status).toBe(429);
    expect(mocks.getSignedUrl).toHaveBeenCalledTimes(0);
    expect(mocks.checkRateLimit).toHaveBeenCalledWith('apply_upload_comp_test_job_test_123', 30, 3600);
  });

  it('🔴 시험 8: 정상 요청 시 응답 필드 5개(기존 이름 그대로) 유지', async () => {
    const res = await POST(makeReq({
      company_code: 'comp_test', jobId: 'job_test_123', idempotencyKey: 'cand_test_999',
      resumeFileName: 'dummy_resume.pdf', resumeContentType: 'application/pdf',
      photoFileName: 'dummy_photo.jpg', photoContentType: 'image/jpeg',
    }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual([
      'candidateId', 'photoReadUrl', 'photoUploadUrl', 'resumeReadUrl', 'resumeUploadUrl',
    ].sort());
    expect(body.candidateId).toBe('cand_test_999');
    expect(mocks.getSignedUrl).toHaveBeenCalledTimes(2);
  });

  it('🔴 시험 9: 존재하지 않는 채용 공고(JobPostings 미존재) 요청 시 404 반환 및 서명 URL 발급 0회', async () => {
    mocks.jobDocGet.mockResolvedValueOnce({ exists: false, data: () => undefined });
    const res = await POST(makeReq({ company_code: 'comp_test', jobId: 'non_existent_job', resumeFileName: 'dummy_resume.pdf', resumeContentType: 'application/pdf' }));
    expect(res.status).toBe(404);
    expect(mocks.getSignedUrl).toHaveBeenCalledTimes(0);
  });

  it('시험 10: 마감된 공고(status: CLOSED) 요청 시 403 반환 및 서명 URL 발급 0회', async () => {
    mocks.jobDocGet.mockResolvedValueOnce({ exists: true, data: () => ({ status: 'CLOSED' }) });
    const res = await POST(makeReq({ company_code: 'comp_test', jobId: 'job_test_123', resumeFileName: 'dummy_resume.pdf', resumeContentType: 'application/pdf' }));
    expect(res.status).toBe(403);
    expect(mocks.getSignedUrl).toHaveBeenCalledTimes(0);
  });

  it('시험 11: 옛 값 OPEN 공고 요청 시 200 반환', async () => {
    mocks.jobDocGet.mockResolvedValueOnce({ exists: true, data: () => ({ status: 'OPEN' }) });
    const res = await POST(makeReq({ company_code: 'comp_test', jobId: 'job_test_123', resumeFileName: 'dummy_resume.pdf', resumeContentType: 'application/pdf' }));
    expect(res.status).toBe(200);
  });

  it('시험 12: idempotencyKey 에 허용되지 않은 문자나 64자 초과 시 400 반환', async () => {
    const res1 = await POST(makeReq({ company_code: 'comp_test', jobId: 'job_test_123', idempotencyKey: 'bad/key', resumeFileName: 'dummy.pdf', resumeContentType: 'application/pdf' }));
    expect(res1.status).toBe(400);

    const res2 = await POST(makeReq({ company_code: 'comp_test', jobId: 'job_test_123', idempotencyKey: 'a'.repeat(65), resumeFileName: 'dummy.pdf', resumeContentType: 'application/pdf' }));
    expect(res2.status).toBe(400);
  });

  it('시험 13: 발급된 presigned command 에 ContentLength 조건 포함', async () => {
    const res = await POST(makeReq({ company_code: 'comp_test', jobId: 'job_test_123', resumeFileName: 'dummy.pdf', resumeContentType: 'application/pdf' }));
    expect(res.status).toBe(200);
    const command = mocks.getSignedUrl.mock.calls[0][1];
    expect(command.input.ContentLength).toBeDefined();
    expect(command.input.ContentLength).toBe(20 * 1024 * 1024);
  });
});
