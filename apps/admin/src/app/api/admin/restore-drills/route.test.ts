import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';

let mockIsAdmin = true;
let mockDrillsDocs: any[] = [];
let mockBackupsDocs: any[] = [];
const mockAdd = vi.fn();
const mockLogAuditEvent = vi.fn();

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(async (req: Request) => {
    const auth = req.headers.get('authorization');
    if (!auth || !auth.includes('valid-token') || !mockIsAdmin) {
      const err: any = new Error('AUTH_FAILED');
      err.status = 401;
      throw err;
    }
    return { uid: 'admin-1', email: 'admin@cobil.one', role: 'admin' };
  }),
  createErrorResponse: (msg: string, status = 400) =>
    new Response(JSON.stringify({ error: msg }), { status }),
  logAuditEvent: (...args: any[]) => mockLogAuditEvent(...args),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: (col: string) => {
      if (col === 'RestoreDrills') {
        return {
          orderBy: () => ({
            get: async () => ({ docs: mockDrillsDocs }),
          }),
          get: async () => ({ docs: mockDrillsDocs }),
          add: mockAdd,
        };
      }
      if (col === 'CronRuns') {
        return {
          doc: () => ({
            collection: () => ({
              where: () => ({
                get: async () => ({ docs: mockBackupsDocs }),
              }),
              limit: () => ({
                get: async () => ({ docs: mockBackupsDocs }),
              }),
            }),
          }),
        };
      }
      return { get: async () => ({ docs: [] }) };
    },
  },
}));

describe('Admin Restore Drills API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAdmin = true;
    mockAdd.mockResolvedValue({ id: 'new-drill-id' });
    mockLogAuditEvent.mockResolvedValue(true);
    mockDrillsDocs = [
      {
        id: 'drill-1',
        data: () => ({
          quarter: '2026Q3',
          performed_at: new Date('2026-09-15T00:00:00Z'),
          performed_by: 'tester@cobil.one',
          scope: '전체',
          target_project: 'drill-project',
          duration_min: 30,
          result: 'OK',
          notes: '성공',
        }),
      },
    ];
    mockBackupsDocs = [
      {
        id: 'run-b1',
        data: () => ({
          started_at: new Date(),
          ok: true,
          ms: 450,
          meta: { bytes: 1024, collections: 'ALL', bucket_path: 'gs://backup' },
        }),
      },
    ];
  });

  it('GET /api/admin/restore-drills - 미인증 시 401 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/restore-drills');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('GET /api/admin/restore-drills - 관리자 인증 시 연습 목록, 백업 이력 및 경고 상태 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/restore-drills', {
      headers: { authorization: 'Bearer valid-token' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.drills.length).toBe(1);
    expect(data.drills[0].quarter).toBe('2026Q3');
    expect(data.backups.length).toBe(1);
    expect(typeof data.current_quarter).toBe('string');
  });

  it('POST /api/admin/restore-drills - 체크리스트 누락 시 400 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/restore-drills', {
      method: 'POST',
      headers: { authorization: 'Bearer valid-token', 'content-type': 'application/json' },
      body: JSON.stringify({
        quarter: '2026Q4',
        scope: '전체',
        target_project: 'drill',
        duration_min: 20,
        result: 'OK',
        notes: '테스트',
        checklist: [true, false, true, true, true], // 2번째 항목 누락
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('POST /api/admin/restore-drills - 정상 입력 시 append-only 저장 및 감사 기록', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/restore-drills', {
      method: 'POST',
      headers: { authorization: 'Bearer valid-token', 'content-type': 'application/json' },
      body: JSON.stringify({
        quarter: '2026Q4',
        scope: '전체 컬렉션 복원',
        target_project: 'cobilone-drill-project',
        duration_min: 35,
        result: 'OK',
        notes: '모든 데이터 정합성 일치 확인 완료',
        checklist: [true, true, true, true, true],
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.id).toBe('new-drill-id');

    expect(mockAdd).toHaveBeenCalledTimes(1);
    const addedData = mockAdd.mock.calls[0][0];
    expect(addedData.quarter).toBe('2026Q4');
    expect(addedData.result).toBe('OK');
    expect(addedData.performed_by).toBe('admin@cobil.one');

    expect(mockLogAuditEvent).toHaveBeenCalledTimes(1);
  });
});
