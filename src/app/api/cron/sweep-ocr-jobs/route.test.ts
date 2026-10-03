process.env.CRON_SECRET = 'test-cron-secret-32bytes-secure!';

import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  refundOcrLock: vi.fn(),
  idempotencyGet: vi.fn(),
}));

vi.mock('@/services/tokens/ocrTokenLock', () => ({
  refundOcrLock: mocks.refundOcrLock,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn((colName: string) => ({
      where: vi.fn(() => ({
        where: vi.fn(() => ({
          limit: vi.fn(() => ({
            get: mocks.idempotencyGet,
          })),
        })),
      })),
    })),
  })),
}));

import { GET } from './route';

describe('GET /api/cron/sweep-ocr-jobs', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.refundOcrLock.mockResolvedValue({ refunded: true });
  });

  it('인증 헤더 누락 시 401 반환 및 환불 서비스 미호출', async () => {
    const req = new NextRequest('http://localhost/api/cron/sweep-ocr-jobs');
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(mocks.idempotencyGet).not.toHaveBeenCalled();
    expect(mocks.refundOcrLock).not.toHaveBeenCalled();
  });

  it('잘못된 CRON_SECRET 토큰 전달 시 401 반환', async () => {
    const req = new NextRequest('http://localhost/api/cron/sweep-ocr-jobs', {
      headers: { authorization: 'Bearer wrong-secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(mocks.refundOcrLock).not.toHaveBeenCalled();
  });

  it('타임아웃 유령 작업이 없을 때 count: 0 및 200 반환', async () => {
    mocks.idempotencyGet.mockResolvedValue({ empty: true, docs: [] });

    const req = new NextRequest('http://localhost/api/cron/sweep-ocr-jobs', {
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.count).toBe(0);
    expect(mocks.refundOcrLock).not.toHaveBeenCalled();
  });

  it('1분 이상 지체된 PROCESSING 작업 자동 환불 처리 (200 OK)', async () => {
    mocks.idempotencyGet.mockResolvedValue({
      empty: false,
      docs: [
        {
          id: 'job-key-1',
          data: () => ({ status: 'PROCESSING', company_code: 'COMP-A' }),
        },
        {
          id: 'job-key-2',
          // eslint-disable-next-line no-restricted-syntax -- 옛 필드명(companyCode) 문서 호환 검증용 픽스처
          data: () => ({ status: 'PROCESSING', companyCode: 'COMP-B' }),
        },
      ],
    });

    const req = new NextRequest('http://localhost/api/cron/sweep-ocr-jobs', {
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.count).toBe(2);
    expect(mocks.refundOcrLock).toHaveBeenCalledTimes(2);
  });

  it('company_code가 없는 작업은 건너뜀', async () => {
    mocks.idempotencyGet.mockResolvedValue({
      empty: false,
      docs: [
        {
          id: 'job-key-invalid',
          data: () => ({ status: 'PROCESSING' }),
        },
      ],
    });

    const req = new NextRequest('http://localhost/api/cron/sweep-ocr-jobs', {
      headers: { authorization: 'Bearer test-cron-secret-32bytes-secure!' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.count).toBe(0);
    expect(mocks.refundOcrLock).not.toHaveBeenCalled();
  });
});
