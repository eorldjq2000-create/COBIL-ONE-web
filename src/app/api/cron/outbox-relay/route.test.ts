import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mockQuery = vi.fn();
const mockRelease = vi.fn();
const mockConnect = vi.fn();
const mockGetPgPoolConnection = vi.fn();
const mockIsAuthorizedCron = vi.fn();
const mockGetAdminDb = vi.fn();
const mockProcessPostgresOutboxRelay = vi.fn();
const mockProcessFirestoreOutboxRelay = vi.fn();

vi.mock('@/lib/cronAuth', () => ({
  isAuthorizedCron: (req: any) => mockIsAuthorizedCron(req),
}));

vi.mock('@/lib/db/pgConnection', () => ({
  getPgPoolConnection: () => mockGetPgPoolConnection(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => mockGetAdminDb(),
}));

vi.mock('./outboxPostgresRelay', () => ({
  processPostgresOutboxRelay: (...args: any[]) => mockProcessPostgresOutboxRelay(...args),
}));

vi.mock('./outboxFirestoreRelay', () => ({
  processFirestoreOutboxRelay: (...args: any[]) => mockProcessFirestoreOutboxRelay(...args),
}));

import { GET } from './route';

describe('GET /api/cron/outbox-relay', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetAdminDb.mockReturnValue({ fake: 'adminDb' });
    mockQuery.mockResolvedValue({ rowCount: 0, rows: [] });
    mockRelease.mockReturnValue(undefined);
    mockConnect.mockResolvedValue({
      query: mockQuery,
      release: mockRelease,
    });
    mockGetPgPoolConnection.mockReturnValue({
      connect: mockConnect,
    });
  });

  it('CRON 인증 실패 → 401 + getPgPoolConnection·processFirestoreOutboxRelay 호출 0회', async () => {
    mockIsAuthorizedCron.mockReturnValue(false);

    const req = new NextRequest('http://localhost:3000/api/cron/outbox-relay');
    const res = await GET(req);

    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json.error).toBe('Unauthorized scheduling call.');
    expect(mockGetPgPoolConnection).not.toHaveBeenCalled();
    expect(mockProcessFirestoreOutboxRelay).not.toHaveBeenCalled();
  });

  it('getPgPoolConnection 이 throw → 200, postgresError 존재, processFirestoreOutboxRelay 1회 호출, 응답 본문에 throw 한 에러 메시지 문자열이 없음', async () => {
    mockIsAuthorizedCron.mockReturnValue(true);
    const sensitiveErrorMsg = 'SENSITIVE_DATABASE_URL_LEAK_FAILED_TO_CONNECT_XYZ';
    mockGetPgPoolConnection.mockImplementation(() => {
      throw new Error(sensitiveErrorMsg);
    });
    mockProcessFirestoreOutboxRelay.mockResolvedValue(5);

    const req = new NextRequest('http://localhost:3000/api/cron/outbox-relay');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.postgresError).toBe('POSTGRES_UNAVAILABLE');
    expect(json.processedCount).toBe(5);
    expect(json.heartbeat).toBeDefined();
    expect(mockProcessFirestoreOutboxRelay).toHaveBeenCalledTimes(1);

    const rawResponseBody = JSON.stringify(json);
    expect(rawResponseBody).not.toContain(sensitiveErrorMsg);
    expect(mockRelease).not.toHaveBeenCalled();
  });

  it('pool.connect() 가 reject → 위와 같고 release 호출 0회(터지지 않음)', async () => {
    mockIsAuthorizedCron.mockReturnValue(true);
    const sensitiveErrorMsg = 'SENSITIVE_SOCKET_TIMEOUT_PG_PASSWORD_REJECT';
    mockConnect.mockRejectedValue(new Error(sensitiveErrorMsg));
    mockProcessFirestoreOutboxRelay.mockResolvedValue(3);

    const req = new NextRequest('http://localhost:3000/api/cron/outbox-relay');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.postgresError).toBe('POSTGRES_UNAVAILABLE');
    expect(json.processedCount).toBe(3);
    expect(mockProcessFirestoreOutboxRelay).toHaveBeenCalledTimes(1);
    expect(mockRelease).toHaveBeenCalledTimes(0);
    expect(JSON.stringify(json)).not.toContain(sensitiveErrorMsg);
  });

  it('BEGIN 이후 processPostgresOutboxRelay 가 throw → ROLLBACK 쿼리 호출 + client.release() 정확히 1회 + Firestore 처리 1회', async () => {
    mockIsAuthorizedCron.mockReturnValue(true);
    mockProcessPostgresOutboxRelay.mockRejectedValue(new Error('Outbox query deadlocked'));
    mockProcessFirestoreOutboxRelay.mockResolvedValue(2);

    const req = new NextRequest('http://localhost:3000/api/cron/outbox-relay');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(false);
    expect(json.postgresError).toBe('POSTGRES_UNAVAILABLE');
    expect(json.processedCount).toBe(2);
    expect(mockQuery).toHaveBeenCalledWith('BEGIN;');
    expect(mockQuery).toHaveBeenCalledWith('ROLLBACK;');
    expect(mockRelease).toHaveBeenCalledTimes(1);
    expect(mockProcessFirestoreOutboxRelay).toHaveBeenCalledTimes(1);
  });

  it('정상 → processedCount = postgres id 수 + firestore 건수, release 1회', async () => {
    mockIsAuthorizedCron.mockReturnValue(true);
    mockProcessPostgresOutboxRelay.mockResolvedValue(['outbox-1', 'outbox-2', 'outbox-3']);
    mockProcessFirestoreOutboxRelay.mockResolvedValue(7);

    const req = new NextRequest('http://localhost:3000/api/cron/outbox-relay');
    const res = await GET(req);

    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.processedCount).toBe(10); // 3 + 7
    expect(json.heartbeat).toBeDefined();
    expect(mockQuery).toHaveBeenCalledWith('BEGIN;');
    expect(mockQuery).toHaveBeenCalledWith('COMMIT;');
    expect(mockRelease).toHaveBeenCalledTimes(1);
    expect(mockProcessFirestoreOutboxRelay).toHaveBeenCalledTimes(1);
  });

  it('Firestore 처리 throw → 500 계열(apiError), release 1회', async () => {
    mockIsAuthorizedCron.mockReturnValue(true);
    mockProcessPostgresOutboxRelay.mockResolvedValue(['outbox-1']);
    mockProcessFirestoreOutboxRelay.mockRejectedValue(new Error('Firestore quota exceeded'));

    const req = new NextRequest('http://localhost:3000/api/cron/outbox-relay');
    const res = await GET(req);

    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toBe('서버 오류가 발생했습니다.');
    expect(mockRelease).toHaveBeenCalledTimes(1);
  });
});
