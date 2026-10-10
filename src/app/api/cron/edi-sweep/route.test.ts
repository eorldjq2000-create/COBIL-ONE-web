import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/cronAuth', () => ({
  isAuthorizedCron: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({ fakeDb: true })),
}));

vi.mock('@/services/scm/edi/sweep/ediLeaseSweep', () => ({
  sweepExpiredSendLeases: vi.fn(),
}));

vi.mock('@/services/scm/edi/sweep/ediRawExpirySweep', () => ({
  sweepExpiredRaw: vi.fn(),
}));

import { isAuthorizedCron } from '@/lib/cronAuth';
import { getAdminDb } from '@/lib/firebase-admin';
import { sweepExpiredSendLeases } from '@/services/scm/edi/sweep/ediLeaseSweep';
import { sweepExpiredRaw } from '@/services/scm/edi/sweep/ediRawExpirySweep';
import { GET, POST } from './route';

describe('edi-sweep route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('인증 실패 시 401을 반환하고 서비스와 DB를 호출하지 않아야 한다', async () => {
    vi.mocked(isAuthorizedCron).mockReturnValue(false);
    const req = new NextRequest('http://localhost/api/cron/edi-sweep');

    const resGet = await GET(req);
    expect(resGet.status).toBe(401);
    const jsonGet = await resGet.json();
    expect(jsonGet).toEqual({ error: 'Unauthorized' });

    const resPost = await POST(req);
    expect(resPost.status).toBe(401);

    expect(getAdminDb).not.toHaveBeenCalled();
    expect(sweepExpiredSendLeases).not.toHaveBeenCalled();
    expect(sweepExpiredRaw).not.toHaveBeenCalled();
  });

  it('GET 및 POST 정상 호출 시 200과 lease -> raw 단계 결과를 반환해야 한다', async () => {
    vi.mocked(isAuthorizedCron).mockReturnValue(true);
    const callOrder: string[] = [];
    vi.mocked(sweepExpiredSendLeases).mockImplementation(async () => {
      callOrder.push('lease');
      return { step: 'lease', ok: true, processed: 3, skipped: 1 };
    });
    vi.mocked(sweepExpiredRaw).mockImplementation(async () => {
      callOrder.push('raw');
      return { step: 'raw', ok: true, processed: 10, skipped: 0 };
    });

    const req = new NextRequest('http://localhost/api/cron/edi-sweep');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();

    expect(callOrder).toEqual(['lease', 'raw']);
    expect(json).toEqual({
      success: true,
      steps: [
        { step: 'lease', ok: true, processed: 3, skipped: 1 },
        { step: 'raw', ok: true, processed: 10, skipped: 0 },
      ],
    });

    const resPost = await POST(req);
    expect(resPost.status).toBe(200);
  });

  it('한 단계에서 예외가 발생해도 다음 단계는 실행되고 오류 문구가 노출되지 않아야 한다', async () => {
    vi.mocked(isAuthorizedCron).mockReturnValue(true);
    const secretError = 'SENSITIVE_LEAK_DATABASE_CRASH';
    vi.mocked(sweepExpiredSendLeases).mockRejectedValue(new Error(secretError));
    vi.mocked(sweepExpiredRaw).mockResolvedValue({ step: 'raw', ok: true, processed: 2, skipped: 0 });

    const req = new NextRequest('http://localhost/api/cron/edi-sweep');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toContain(secretError);

    const json = JSON.parse(text);
    expect(json.success).toBe(true);
    expect(json.steps[0]).toEqual({ step: 'lease', ok: false, processed: 0, skipped: 0, code: 'STEP_FAILED' });
    expect(json.steps[1]).toEqual({ step: 'raw', ok: true, processed: 2, skipped: 0 });
    expect(sweepExpiredRaw).toHaveBeenCalled();
  });
});
