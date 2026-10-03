process.env.CRON_SECRET = 'test-cron-secret-32bytes-secure!';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  candidatesGet: vi.fn(),
  batchUpdate: vi.fn(),
  batchCommit: vi.fn(),
  s3Send: vi.fn(),
  deleteField: vi.fn(() => 'FIELD_DELETE_SENTINEL'),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collectionGroup: vi.fn((colName: string) => ({
      where: vi.fn((field: string, op: string, val: string) => ({
        get: mocks.candidatesGet,
      })),
    })),
    batch: vi.fn(() => ({
      update: mocks.batchUpdate,
      commit: mocks.batchCommit,
    })),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    delete: mocks.deleteField,
  },
}));

vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: class {
    send = mocks.s3Send;
  },
  DeleteObjectCommand: class {
    constructor(public params: unknown) {}
  },
}));

import { GET } from './route';

describe('GET /api/cron/purge-expired-sar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.batchCommit.mockResolvedValue(undefined);
    mocks.s3Send.mockResolvedValue({});
  });

  it('CRON_SECRET 인증 헤더 누락 시 401 반환 및 DB 조회 0건', async () => {
    const req = new NextRequest('http://localhost/api/cron/purge-expired-sar');
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(mocks.candidatesGet).not.toHaveBeenCalled();
    expect(mocks.batchCommit).not.toHaveBeenCalled();
  });

  it('잘못된 CRON_SECRET 토큰 전달 시 401 반환 및 DB 조회 0건', async () => {
    const req = new NextRequest('http://localhost/api/cron/purge-expired-sar', {
      headers: { authorization: 'Bearer wrong-secret-token' },
    });
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(mocks.candidatesGet).not.toHaveBeenCalled();
  });

  it('만료 대상이 없는 경우 200 반환 및 purgedCount: 0', async () => {
    const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    mocks.candidatesGet.mockResolvedValue({
      docs: [
        {
          id: 'cand-recent-rejected',
          ref: { path: 'Companies/C1/Candidates/cand-recent-rejected' },
          data: () => ({
            stage: 'REJECTED',
            talentPoolAgreed: false,
            rejectedAt: { toDate: () => twoDaysAgo },
          }),
        },
        {
          id: 'cand-pool-agreed-safe',
          ref: { path: 'Companies/C1/Candidates/cand-pool-agreed-safe' },
          data: () => ({
            stage: 'REJECTED',
            talentPoolAgreed: true,
            rejectedAt: { toDate: () => thirtyDaysAgo },
          }),
        },
      ],
    });

    const req = new NextRequest('http://localhost/api/cron/purge-expired-sar', {
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.purgedCount).toBe(0);
    expect(mocks.batchCommit).not.toHaveBeenCalled();
    expect(mocks.s3Send).not.toHaveBeenCalled();
  });

  it('보관기한 경과한 불합격자(미동의 6일, 인재풀 181일) 파기 및 R2 삭제 수행', async () => {
    const sixDaysAgo = new Date(Date.now() - 6 * 24 * 60 * 60 * 1000);
    const oneEightyOneDaysAgo = new Date(Date.now() - 181 * 24 * 60 * 60 * 1000);

    const doc1 = {
      id: 'cand-expired-normal',
      ref: { path: 'Companies/C1/Candidates/cand-expired-normal' },
      data: () => ({
        stage: 'REJECTED',
        talentPoolAgreed: false,
        rejectedAt: { toDate: () => sixDaysAgo },
        resumeUrl: 'https://r2.storage/public/C1/resumes/r1.pdf',
        photoUrl: 'https://r2.storage/public/C1/photos/p1.jpg',
      }),
    };

    const doc2 = {
      id: 'cand-expired-pool',
      ref: { path: 'Companies/C1/Candidates/cand-expired-pool' },
      data: () => ({
        stage: 'REJECTED',
        talentPoolAgreed: true,
        rejectedAt: { toDate: () => oneEightyOneDaysAgo },
        resumeUrl: 'C1/resumes/r2.pdf',
      }),
    };

    mocks.candidatesGet.mockResolvedValue({
      docs: [doc1, doc2],
    });

    const req = new NextRequest('http://localhost/api/cron/purge-expired-sar', {
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.purgedCount).toBe(2);
    expect(mocks.s3Send).toHaveBeenCalledTimes(3);
    expect(mocks.batchUpdate).toHaveBeenCalledTimes(2);
    expect(mocks.batchCommit).toHaveBeenCalledTimes(1);
  });

  it('rejectedAt 날짜 필드가 없는 문서는 건너뜀', async () => {
    mocks.candidatesGet.mockResolvedValue({
      docs: [
        {
          id: 'cand-no-date',
          ref: { path: 'Companies/C1/Candidates/cand-no-date' },
          data: () => ({
            stage: 'REJECTED',
            talentPoolAgreed: false,
          }),
        },
      ],
    });

    const req = new NextRequest('http://localhost/api/cron/purge-expired-sar', {
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.purgedCount).toBe(0);
    expect(mocks.batchCommit).not.toHaveBeenCalled();
  });
});
