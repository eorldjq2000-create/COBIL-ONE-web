import { describe, it, expect, vi, beforeEach } from 'vitest';

const mocks = vi.hoisted(() => ({
  isAuthorizedCron: vi.fn(),
  runParcelCron: vi.fn(),
  getAdminDb: vi.fn(() => ({})),
}));

vi.mock('@/lib/cronAuth', () => ({
  isAuthorizedCron: mocks.isAuthorizedCron,
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

vi.mock('@/services/logistics/parcelCron/runner', () => ({
  runParcelCron: mocks.runParcelCron,
}));

import { GET, POST } from './route';

describe('/api/cron/parcel-tracking route tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('인증 실패 시 401 응답을 반환한다 (GET, POST)', async () => {
    mocks.isAuthorizedCron.mockReturnValue(false);

    const getReq = new Request('http://localhost/api/cron/parcel-tracking', { method: 'GET' });
    const getRes = await GET(getReq);
    expect(getRes.status).toBe(401);
    const getJson = await getRes.json();
    expect(getJson).toEqual({ error: 'Unauthorized' });

    const postReq = new Request('http://localhost/api/cron/parcel-tracking', { method: 'POST' });
    const postRes = await POST(postReq);
    expect(postRes.status).toBe(401);
    const postJson = await postRes.json();
    expect(postJson).toEqual({ error: 'Unauthorized' });
  });

  it('인증 성공 시 runParcelCron 결과(stages)와 200을 반환한다 (원문 에러 노출 0)', async () => {
    mocks.isAuthorizedCron.mockReturnValue(true);
    mocks.runParcelCron.mockResolvedValue({
      stages: [
        { stage: 'recover', ok: true, processed: 1, skipped: 0 },
        { stage: 'relookup', ok: true, processed: 0, skipped: 0 },
        { stage: 'tracking', ok: true, processed: 0, skipped: 0 },
        { stage: 'cleanup', ok: true, processed: 0, skipped: 0 },
      ],
    });

    const req = new Request('http://localhost/api/cron/parcel-tracking', { method: 'POST' });
    const res = await POST(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.stages).toBeDefined();
    expect(json.stages).toHaveLength(4);
    expect(json.stages[0].stage).toBe('recover');
    expect(json.stages[0].processed).toBe(1);
  });

  it('서버 예외 발생 시 에러 원문을 노출하지 않고 500을 반환한다', async () => {
    mocks.isAuthorizedCron.mockReturnValue(true);
    mocks.runParcelCron.mockRejectedValue(
      new Error('CRITICAL_DB_CREDENTIAL_LEAK_SECRET_12345')
    );

    const req = new Request('http://localhost/api/cron/parcel-tracking', { method: 'GET' });
    const res = await GET(req);
    expect(res.status).toBe(500);

    const json = await res.json();
    expect(json).toEqual({ error: 'Internal Server Error' });
    expect(JSON.stringify(json)).not.toContain('CRITICAL_DB_CREDENTIAL_LEAK_SECRET_12345');
  });
});
