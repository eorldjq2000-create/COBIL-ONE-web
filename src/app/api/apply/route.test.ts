import { beforeEach, describe, expect, it, vi } from 'vitest';
import { signResumeToken } from './applyToken';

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

describe('POST /api/apply (SEC-11)', () => {
  const makeValidToken = (overrides?: Partial<{ company_code: string; jobId: string; candidateId: string; resumeUrl: string; exp: number }>) => {
    return signResumeToken(
      {
        company_code: overrides?.company_code ?? 'COMP_01',
        jobId: overrides?.jobId ?? 'JOB_01',
        candidateId: overrides?.candidateId ?? 'CAND_01',
        resumeUrl: overrides?.resumeUrl ?? 'public/코빌원/COMP_01/JOB_01/CAND_01_resume_test.pdf',
        exp: overrides?.exp ?? Date.now() + 3600000,
      },
      TEST_SECRET
    );
  };

  const getValidFields = () => ({
    // eslint-disable-next-line no-restricted-syntax -- formData 필드명 매핑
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
    resumeToken: makeValidToken(),
  });

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.APPLY_HMAC_SECRET = TEST_SECRET;
    mocks.checkRateLimit.mockResolvedValue({ success: true, limit: 30, remaining: 29, reset: Date.now() + 3600000 });
    mocks.jobGet.mockResolvedValue({ exists: true, data: () => ({ title: '프론트엔드 개발자', status: 'ACTIVE' }) });
    mocks.candidateGet.mockResolvedValue({ exists: false });
    mocks.candidateSet.mockResolvedValue(undefined);
  });

  describe('거부(부수효과 0회 — set 호출 0회 단언)', () => {
    it('name 누락 시 400 및 set 0회', async () => {
      const { name, ...noName } = getValidFields();
      const res = await POST(createRequest(noName));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('INVALID_INPUT');
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });

    it('email 형식 오류 시 400 및 set 0회', async () => {
      const res = await POST(createRequest({ ...getValidFields(), email: 'not-an-email' }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('INVALID_INPUT');
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });

    it('resumeToken 누락 시 400 및 set 0회', async () => {
      const { resumeToken, ...noToken } = getValidFields();
      const res = await POST(createRequest(noToken));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('INVALID_INPUT');
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });

    it('resumeToken 변조 시 400 및 set 0회', async () => {
      const valid = getValidFields();
      const tampered = valid.resumeToken + 'tampered';
      const res = await POST(createRequest({ ...valid, resumeToken: tampered }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('INVALID_INPUT');
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });

    it('resumeToken 이 다른 공고 대상인 경우 400 및 set 0회', async () => {
      const otherJobToken = makeValidToken({ jobId: 'OTHER_JOB' });
      const res = await POST(createRequest({ ...getValidFields(), resumeToken: otherJobToken }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('INVALID_INPUT');
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });

    it('resumeToken 만료 시 400 및 set 0회', async () => {
      const expiredToken = makeValidToken({ exp: Date.now() - 1000 });
      const res = await POST(createRequest({ ...getValidFields(), resumeToken: expiredToken }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('INVALID_INPUT');
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });

    it('서버 비밀키 미설정 시 500 반환 및 set 0회', async () => {
      delete process.env.APPLY_HMAC_SECRET;
      delete process.env.MFA_ENCRYPTION_SECRET;
      delete process.env.PORTONE_API_SECRET;
      delete process.env.FIREBASE_PRIVATE_KEY;
      const res = await POST(createRequest(getValidFields()));
      expect(res.status).toBe(500);
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });

    it('customAnswers 20,001자 초과 시 400 및 set 0회', async () => {
      const res = await POST(createRequest({ ...getValidFields(), customAnswers: 'a'.repeat(20001) }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('INVALID_INPUT');
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });

    it('customAnswers 가 배열일 경우 400 및 set 0회', async () => {
      const res = await POST(createRequest({ ...getValidFields(), customAnswers: JSON.stringify(['item1', 'item2']) }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('INVALID_INPUT');
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });

    it('resumeUrl 이 외부 임의 URL일 경우 400 및 set 0회', async () => {
      const res = await POST(createRequest({ ...getValidFields(), resumeUrl: 'https://evil.com/resume.pdf' }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('INVALID_INPUT');
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });

    it('resumeUrl 이 서버 발급 형식(public/코빌원/...)이 아닐 경우 400 및 set 0회', async () => {
      const res = await POST(createRequest({ ...getValidFields(), resumeUrl: 'attacker/public/코빌원/COMP_01/JOB_01/CAND_01_resume_test.pdf' }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('INVALID_INPUT');
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });

    it('레이트리밋 초과(429) 시 set 0회', async () => {
      mocks.checkRateLimit.mockResolvedValueOnce({ success: false, limit: 30, remaining: 0, reset: Date.now() + 1000 });
      const res = await POST(createRequest(getValidFields()));
      expect(res.status).toBe(429);
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });

    it('공고 없음(404) 시 set 0회', async () => {
      mocks.jobGet.mockResolvedValueOnce({ exists: false });
      const res = await POST(createRequest(getValidFields()));
      expect(res.status).toBe(404);
      expect((await res.json()).error).toBe('JOB_NOT_FOUND');
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });

    it('마감된 공고(status: CLOSED) 지원 시 403 및 set 0회', async () => {
      mocks.jobGet.mockResolvedValueOnce({ exists: true, data: () => ({ title: '프론트엔드 개발자', status: 'CLOSED' }) });
      const res = await POST(createRequest(getValidFields()));
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe('JOB_CLOSED');
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });
  });

  describe('정상 및 멱등 동작', () => {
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
          phone: '010-1234-5678',
          stage: 'APPLIED',
          talentPoolAgreed: true,
          customAnswers: { q1: '답변 1', q2: '답변 2' },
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
      expect(data.candidateId).toBe('CAND_01');
      expect(mocks.candidateSet).toHaveBeenCalledTimes(0);
    });
  });
});
