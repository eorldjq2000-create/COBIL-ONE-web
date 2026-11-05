import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getApplySecret, signResumeToken } from './applyToken';

const mocks = vi.hoisted(() => ({
  checkRateLimit: vi.fn(),
  candidateSet: vi.fn(),
  candidateGet: vi.fn(),
  jobGet: vi.fn(),
}));

vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'MOCK_TIMESTAMP') },
}));

vi.mock('@/lib/firebase-admin', () => {
  const candidateDoc = { get: mocks.candidateGet, set: mocks.candidateSet };
  const candidatesCol = { doc: vi.fn(() => candidateDoc) };
  const jobDoc = {
    get: mocks.jobGet,
    collection: vi.fn((c: string) => (c === 'Candidates' ? candidatesCol : {})),
  };
  const jobPostingsCol = { doc: vi.fn(() => jobDoc) };
  const companyDoc = {
    collection: vi.fn((c: string) => (c === 'JobPostings' ? jobPostingsCol : {})),
  };
  const companiesCol = { doc: vi.fn(() => companyDoc) };
  const adminDb = {
    collection: vi.fn((c: string) => (c === 'Companies' ? companiesCol : {})),
  };
  return { adminDb };
});

import { POST } from './route';

const TEST_SECRET = 'apply_secret_test_32_bytes_len!!';

function createRequest(fields: Record<string, string | undefined>) {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value !== undefined) formData.append(key, value);
  }
  return new Request('http://localhost:3000/api/apply', { method: 'POST', body: formData });
}

describe('POST /api/apply (정상 동작 & 사진 토큰 검증)', () => {
  const makeToken = (overrides?: Partial<{
    company_code: string;
    jobId: string;
    candidateId: string;
    resumeUrl: string;
    photoUrl?: string;
    exp: number;
  }>) => {
    return signResumeToken(
      {
        company_code: overrides?.company_code ?? 'COMP_01',
        jobId: overrides?.jobId ?? 'JOB_01',
        candidateId: overrides?.candidateId ?? 'CAND_01',
        resumeUrl: overrides?.resumeUrl ?? 'public/코빌원/COMP_01/JOB_01/CAND_01_resume_test.pdf',
        photoUrl: overrides && 'photoUrl' in overrides ? overrides.photoUrl : 'public/코빌원/COMP_01/JOB_01/CAND_01_photo_test.jpg',
        exp: overrides?.exp ?? Date.now() + 3600000,
      },
      getApplySecret()!
    );
  };

  const getValidFields = () => ({
    companyCode: 'COMP_01',
    jobId: 'JOB_01',
    candidateId: 'CAND_01',
    name: '홍길동',
    email: 'hong@example.com',
    phone: '010-1234-5678',
    talentPoolAgreed: 'true',
    resumeUrl: 'public/코빌원/COMP_01/JOB_01/CAND_01_resume_test.pdf',
    photoUrl: 'public/코빌원/COMP_01/JOB_01/CAND_01_photo_test.jpg',
    customAnswers: JSON.stringify({ q1: '답변 1', q2: '답변 2' }),
    resumeToken: makeToken(),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APPLY_HMAC_SECRET = TEST_SECRET;
    mocks.checkRateLimit.mockResolvedValue({ success: true, limit: 30, remaining: 29, reset: Date.now() + 3600000 });
    mocks.jobGet.mockResolvedValue({ exists: true, data: () => ({ title: '프론트엔드 개발자', status: 'ACTIVE' }) });
    mocks.candidateGet.mockResolvedValue({ exists: false });
    mocks.candidateSet.mockResolvedValue(undefined);
  });

  it('올바른 입력 + 유효한 HMAC 토큰 → 200 + set 1회', async () => {
    const valid = getValidFields();
    const res = await POST(createRequest(valid));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.candidateId).toBe('CAND_01');
    expect(mocks.candidateSet).toHaveBeenCalledTimes(1);
    expect(mocks.candidateSet).toHaveBeenCalledWith(
      expect.objectContaining({
        name: '홍길동',
        email: 'hong@example.com',
        stage: 'APPLIED',
        resumeUrl: 'public/코빌원/COMP_01/JOB_01/CAND_01_resume_test.pdf',
        photoUrl: 'public/코빌원/COMP_01/JOB_01/CAND_01_photo_test.jpg',
      })
    );
  });

  it('멱등: 이미 있는 candidateId → 200, set 0회', async () => {
    mocks.candidateGet.mockResolvedValueOnce({ exists: true });
    const res = await POST(createRequest(getValidFields()));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
  });

  it('사진 없는 정상 지원: 토큰도 사진 없음 → 200, set 1회', async () => {
    const fields = getValidFields();
    delete (fields as any).photoUrl;
    fields.resumeToken = makeToken({ photoUrl: undefined });
    const res = await POST(createRequest(fields));
    expect(res.status).toBe(200);
    expect(mocks.candidateSet).toHaveBeenCalledTimes(1);
  });

  it('사진 첨부했으나 토큰에 사진 없음 → 400 TOKEN_PHOTO_MISMATCH, set 0회', async () => {
    const fields = getValidFields();
    fields.resumeToken = makeToken({ photoUrl: undefined });
    const res = await POST(createRequest(fields));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('INVALID_INPUT');
    expect(body.reason).toBe('TOKEN_PHOTO_MISMATCH');
    expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
  });

  it('사진 경로가 토큰과 불일치(변조) → 400 TOKEN_PHOTO_MISMATCH, set 0회', async () => {
    const fields = getValidFields();
    fields.photoUrl = 'public/코빌원/COMP_01/JOB_01/CAND_01_photo_other.jpg';
    const res = await POST(createRequest(fields));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('INVALID_INPUT');
    expect(body.reason).toBe('TOKEN_PHOTO_MISMATCH');
    expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
  });

  it('사진 없는데 토큰에는 사진 경로 있음 → 400 TOKEN_PHOTO_MISMATCH, set 0회', async () => {
    const fields = getValidFields();
    delete (fields as any).photoUrl;
    const res = await POST(createRequest(fields));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('INVALID_INPUT');
    expect(body.reason).toBe('TOKEN_PHOTO_MISMATCH');
    expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
  });
});
