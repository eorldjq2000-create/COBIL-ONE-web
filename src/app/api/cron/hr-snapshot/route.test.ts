import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { GET } from './route';

const { mockCollection, mockGet, mockGenerateHrSnapshot } = vi.hoisted(() => {
  const mockGet = vi.fn().mockResolvedValue({
    size: 2,
    docs: [{ id: 'COMP-A' }, { id: 'COMP-B' }],
  });

  const mockCollection = vi.fn((colName: string) => {
    if (colName === 'Companies') {
      return {
        get: mockGet,
      };
    }
    return {
      get: vi.fn().mockResolvedValue({ size: 0, docs: [] }),
    };
  });

  const mockGenerateHrSnapshot = vi.fn().mockResolvedValue({ success: true });

  return { mockCollection, mockGet, mockGenerateHrSnapshot };
});

vi.mock('@/services/hr-snapshot.service', () => ({
  generateHrSnapshot: (...args: any[]) => mockGenerateHrSnapshot(...args),
}));

vi.mock('@/lib/firebase-admin', () => {
  const mockAdminDb = {
    collection: mockCollection,
  };
  return {
    adminDb: mockAdminDb,
    getAdminDb: () => mockAdminDb,
  };
});

describe('GET /api/cron/hr-snapshot', () => {
  const originalEnv = { ...process.env };
  const TEST_CRON_SECRET = 'valid-test-cron-secret-2026';

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CRON_SECRET = TEST_CRON_SECRET;
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('?force=true 파라미터가 있어도 Authorization 헤더가 없으면 401을 반환하고 부수효과가 없어야 한다', async () => {
    const req = new Request('http://localhost/api/cron/hr-snapshot?force=true', {
      method: 'GET',
    });

    const res = await GET(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('Unauthorized');

    // 부수효과 0회 검증 (Firestore DB 및 Snapshot 서비스 호출 차단)
    expect(mockCollection).not.toHaveBeenCalled();
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockGenerateHrSnapshot).not.toHaveBeenCalled();
  });

  it('틀린 Authorization 헤더 전달 시 401을 반환하고 부수효과가 없어야 한다', async () => {
    const req = new Request('http://localhost/api/cron/hr-snapshot?force=true', {
      method: 'GET',
      headers: {
        authorization: 'Bearer wrong-secret',
      },
    });

    const res = await GET(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('Unauthorized');

    expect(mockCollection).not.toHaveBeenCalled();
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockGenerateHrSnapshot).not.toHaveBeenCalled();
  });

  it('CRON_SECRET 환경변수가 없을 때 Bearer undefined 헤더로 요청해도 401을 반환해야 한다 (fail-closed)', async () => {
    delete process.env.CRON_SECRET;

    const req = new Request('http://localhost/api/cron/hr-snapshot', {
      method: 'GET',
      headers: {
        authorization: 'Bearer undefined',
      },
    });

    const res = await GET(req);
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('Unauthorized');

    expect(mockCollection).not.toHaveBeenCalled();
    expect(mockGet).not.toHaveBeenCalled();
    expect(mockGenerateHrSnapshot).not.toHaveBeenCalled();
  });

  it('올바른 Bearer 토큰 전달 시 200 성공을 반환하고 HR 스냅샷을 생성해야 한다', async () => {
    const req = new Request('http://localhost/api/cron/hr-snapshot?month=2026-05', {
      method: 'GET',
      headers: {
        authorization: `Bearer ${TEST_CRON_SECRET}`,
      },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.message).toContain('HR snapshots generated for 2 companies for month 2026-05');

    // Companies 조회 및 2개 회사에 대한 generateHrSnapshot 실행 확인
    expect(mockCollection).toHaveBeenCalledWith('Companies');
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGenerateHrSnapshot).toHaveBeenCalledTimes(2);
    expect(mockGenerateHrSnapshot).toHaveBeenCalledWith('COMP-A', '2026-05');
    expect(mockGenerateHrSnapshot).toHaveBeenCalledWith('COMP-B', '2026-05');
  });
});
