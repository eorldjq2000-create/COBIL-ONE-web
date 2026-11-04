import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST, PATCH } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';

const mockDocGet = vi.fn();
const mockDocSet = vi.fn().mockResolvedValue({});

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: mockDocGet,
        set: mockDocSet,
      })),
    })),
  },
}));

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn().mockResolvedValue(true),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true, remaining: 19 }),
}));

describe('Admin Maintenance Schedules API (/api/admin/system/schedules)', () => {
  const adminSession = {
    uid: 'admin_test_uid',
    email: 'admin@cobil.kr',
    role: 'admin',
    sessionToken: 'token',
    superAdmin: true,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(adminSession);
    vi.mocked(checkRateLimit).mockResolvedValue({ success: true, remaining: 19, limit: 20, reset: Date.now() + 60000 });
  });

  describe('GET /api/admin/system/schedules', () => {
    it('returns 401 if admin verification fails', async () => {
      vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_REQUIRED'));
      const req = new NextRequest('http://localhost:3000/api/admin/system/schedules');
      const res = await GET(req);
      expect(res.status).toBe(401);
    });

    it('returns schedules array from maintenance config', async () => {
      mockDocGet.mockResolvedValueOnce({
        data: () => ({
          schedules: [{ id: 'sched_1', status: 'SCHEDULED' }],
        }),
      });
      const req = new NextRequest('http://localhost:3000/api/admin/system/schedules');
      const res = await GET(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.schedules).toHaveLength(1);
    });
  });

  describe('POST /api/admin/system/schedules', () => {
    it('returns 429 when rate limit exceeded', async () => {
      vi.mocked(checkRateLimit).mockResolvedValueOnce({ success: false, remaining: 0, limit: 20, reset: 0 });
      const req = new NextRequest('http://localhost:3000/api/admin/system/schedules', {
        method: 'POST',
        body: JSON.stringify({ starts_at: '2026-11-05T02:00:00Z', ends_at: '2026-11-05T04:00:00Z' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(429);
    });

    it('returns 400 when start >= end', async () => {
      const req = new NextRequest('http://localhost:3000/api/admin/system/schedules', {
        method: 'POST',
        body: JSON.stringify({ starts_at: '2026-11-05T04:00:00Z', ends_at: '2026-11-05T02:00:00Z' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
    });

    it('returns 409 when window overlaps existing active schedule', async () => {
      mockDocGet.mockResolvedValueOnce({
        data: () => ({
          schedules: [
            {
              id: 'exist_1',
              starts_at: '2026-11-05T02:00:00Z',
              ends_at: '2026-11-05T04:00:00Z',
              status: 'SCHEDULED',
            },
          ],
        }),
      });
      const req = new NextRequest('http://localhost:3000/api/admin/system/schedules', {
        method: 'POST',
        body: JSON.stringify({ starts_at: '2026-11-05T03:00:00Z', ends_at: '2026-11-05T05:00:00Z' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(409);
    });

    it('creates schedule, updates Firestore, and logs audit', async () => {
      mockDocGet.mockResolvedValueOnce({
        data: () => ({ schedules: [] }),
      });
      const req = new NextRequest('http://localhost:3000/api/admin/system/schedules', {
        method: 'POST',
        body: JSON.stringify({
          starts_at: '2026-11-05T02:00:00Z',
          ends_at: '2026-11-05T04:00:00Z',
          message: '정기 점검',
          notice_hours_before: 12,
        }),
      });
      const res = await POST(req);
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.success).toBe(true);
      expect(json.schedule.status).toBe('SCHEDULED');
      expect(mockDocSet).toHaveBeenCalled();
      expect(logAuditEvent).toHaveBeenCalledWith(
        'MAINTENANCE_SCHEDULE_CREATE',
        adminSession,
        expect.objectContaining({ schedule_id: json.schedule.id })
      );
    });
  });

  describe('PATCH /api/admin/system/schedules', () => {
    it('returns 404 when schedule not found', async () => {
      mockDocGet.mockResolvedValueOnce({ data: () => ({ schedules: [] }) });
      const req = new NextRequest('http://localhost:3000/api/admin/system/schedules', {
        method: 'PATCH',
        body: JSON.stringify({ id: 'non_existent' }),
      });
      const res = await PATCH(req);
      expect(res.status).toBe(404);
    });

    it('cancels schedule, resets active state if current, and logs audit', async () => {
      mockDocGet.mockResolvedValueOnce({
        data: () => ({
          is_active: true,
          active_schedule_id: 'sched_active',
          schedules: [
            { id: 'sched_active', starts_at: '2026-11-05T02:00:00Z', ends_at: '2026-11-05T04:00:00Z', status: 'ACTIVE' },
          ],
        }),
      });
      const req = new NextRequest('http://localhost:3000/api/admin/system/schedules', {
        method: 'PATCH',
        body: JSON.stringify({ id: 'sched_active' }),
      });
      const res = await PATCH(req);
      expect(res.status).toBe(200);
      expect(mockDocSet).toHaveBeenCalledWith(
        expect.objectContaining({ is_active: false, active_schedule_id: null }),
        { merge: true }
      );
      expect(logAuditEvent).toHaveBeenCalledWith('MAINTENANCE_SCHEDULE_CANCEL', adminSession, {
        schedule_id: 'sched_active',
      });
    });
  });
});
