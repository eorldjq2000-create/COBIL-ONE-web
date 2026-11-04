import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';
import { logAuditEvent } from '@/lib/auth/verifyAdmin';

const mockDocGet = vi.fn();
const mockDocSet = vi.fn().mockResolvedValue({});

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: mockDocGet,
        set: mockDocSet,
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            set: vi.fn().mockResolvedValue({}),
            get: vi.fn().mockResolvedValue({ exists: false }),
          })),
        })),
      })),
    })),
  },
}));

vi.mock('@/lib/auth/verifyAdmin', () => ({
  constantTimeCompare: (a: string, b: string) => a === b,
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
  logAuditEvent: vi.fn().mockResolvedValue(true),
  SYSTEM_ACTOR: { uid: 'system', email: 'system@cobil' },
}));

describe('Cron Maintenance Schedule Route (/api/cron/maintenance-schedule)', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv, CRON_SECRET: 'test_cron_secret' };
  });

  it('1. Returns 500 when CRON_SECRET is missing from env', async () => {
    delete process.env.CRON_SECRET;
    const req = new Request('http://localhost:3000/api/cron/maintenance-schedule', {
      headers: { authorization: 'Bearer test_cron_secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(500);
    const json = await res.json();
    expect(json.error).toContain('CONFIG_ERROR');
  });

  it('2. Returns 401 when Authorization Bearer token is missing', async () => {
    const req = new Request('http://localhost:3000/api/cron/maintenance-schedule');
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('3. Returns 401 when secret does not match', async () => {
    const req = new Request('http://localhost:3000/api/cron/maintenance-schedule', {
      headers: { authorization: 'Bearer wrong_secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(401);
  });

  it('4. Successfully executes and updates Firestore when schedule window matches', async () => {
    const now = new Date();
    const startsAt = new Date(now.getTime() - 10000).toISOString();
    const endsAt = new Date(now.getTime() + 60000).toISOString();

    mockDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        is_active: false,
        schedules: [
          {
            id: 'cron_test_1',
            starts_at: startsAt,
            ends_at: endsAt,
            message: '테스트 점검',
            status: 'SCHEDULED',
          },
        ],
      }),
    });

    const req = new Request('http://localhost:3000/api/cron/maintenance-schedule', {
      headers: { authorization: 'Bearer test_cron_secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.changed).toBe(true);
    expect(json.actions).toContain('ACTIVATED: cron_test_1');
    expect(mockDocSet).toHaveBeenCalledWith(
      expect.objectContaining({ is_active: true, active_schedule_id: 'cron_test_1' }),
      { merge: true }
    );
    expect(logAuditEvent).toHaveBeenCalled();
  });

  it('5. Successfully executes and does not update when no changes needed', async () => {
    mockDocGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        is_active: false,
        schedules: [],
      }),
    });

    const req = new Request('http://localhost:3000/api/cron/maintenance-schedule', {
      headers: { authorization: 'Bearer test_cron_secret' },
    });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.changed).toBe(false);
    expect(mockDocSet).not.toHaveBeenCalled();
  });
});
