import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET as getCrons } from './route';
import { GET as getRuns } from './[name]/runs/route';

let mockIsAdmin = true;
let mockCronRunsDocs: any[] = [];
let mockRunsDocs: any[] = [];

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
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: (col: string) => {
      if (col === 'CronRuns') {
        return {
          get: async () => ({
            docs: mockCronRunsDocs,
          }),
          doc: (docName: string) => ({
            collection: (subCol: string) => ({
              orderBy: () => ({
                limit: () => ({
                  get: async () => ({ docs: mockRunsDocs }),
                }),
              }),
              limit: () => ({
                get: async () => ({ docs: mockRunsDocs }),
              }),
            }),
          }),
        };
      }
      return { get: async () => ({ docs: [] }) };
    },
  },
}));

describe('Admin Crons API', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockIsAdmin = true;
    mockCronRunsDocs = [
      {
        id: 'daily-briefing',
        data: () => ({
          last_run_at: new Date(),
          last_ok: true,
          consecutive_failures: 0,
        }),
      },
      {
        id: 'access-log-seal',
        data: () => ({
          last_run_at: new Date(Date.now() - 1000 * 60),
          last_ok: false,
          consecutive_failures: 3,
        }),
      },
    ];
    mockRunsDocs = [
      {
        id: 'run-1',
        data: () => ({
          started_at: new Date(),
          ended_at: new Date(),
          ms: 120,
          ok: true,
          processed: 10,
        }),
      },
    ];
  });

  it('GET /api/admin/crons - 인증 없을 때 401 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/crons');
    const res = await getCrons(req);
    expect(res.status).toBe(401);
  });

  it('GET /api/admin/crons - 관리자 인증 시 크론 요약 목록 및 상태 반환', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/crons', {
      headers: { authorization: 'Bearer valid-token' },
    });
    const res = await getCrons(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.success).toBe(true);
    expect(Array.isArray(body.crons)).toBe(true);

    const briefing = body.crons.find((c: any) => c.name === 'daily-briefing');
    expect(briefing).toBeDefined();
    expect(briefing.status).toBe('OK');

    const seal = body.crons.find((c: any) => c.name === 'access-log-seal');
    expect(seal).toBeDefined();
    expect(seal.status).toBe('FAIL');
    expect(seal.consecutive_failures).toBe(3);
  });

  it('GET /api/admin/crons/[name]/runs - 실행 이력 50회 조회', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/crons/daily-briefing/runs', {
      headers: { authorization: 'Bearer valid-token' },
    });
    const params = Promise.resolve({ name: 'daily-briefing' });
    const res = await getRuns(req, { params });
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.runs.length).toBe(1);
    expect(body.runs[0].ok).toBe(true);
    expect(body.runs[0].processed).toBe(10);
  });
});
