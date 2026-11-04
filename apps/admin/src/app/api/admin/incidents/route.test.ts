import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) => {
    return new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  },
  logAuditEvent: vi.fn(),
}));

const mockAdd = vi.fn();
const mockOrderBy = vi.fn();
const mockPolicyGet = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => {
      if (name === 'Incidents') {
        return {
          orderBy: mockOrderBy,
          add: mockAdd,
        };
      }
      if (name === 'SystemConfig') {
        return {
          doc: vi.fn(() => ({
            get: mockPolicyGet,
          })),
        };
      }
      return {};
    }),
  },
}));

describe('Admin Incidents API (GET/POST /api/admin/incidents)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAdd.mockResolvedValue({ id: 'inc_123' });
    mockOrderBy.mockReturnValue({
      get: vi.fn().mockResolvedValue({
        docs: [
          { id: 'inc_1', data: () => ({ title: '장애 1', duration_hours: 4 }) },
        ],
      }),
    });
    mockPolicyGet.mockResolvedValue({ exists: false, data: () => ({}) });
    vi.mocked(verifyAdmin).mockResolvedValue({
      uid: 'admin_uid',
      email: 'admin@cobil.kr',
      role: 'admin',
      sessionToken: 'token',
    });
  });

  const createReq = (method: string, body?: any) =>
    new NextRequest('http://localhost:3000/api/admin/incidents', {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    });

  it('GET: 인증 실패 시 401', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_MISSING: token required'));
    const res = await GET(createReq('GET'));
    expect(res.status).toBe(401);
  });

  it('GET: 정상 조회 시 200 & 목록 반환', async () => {
    const res = await GET(createReq('GET'));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.incidents).toHaveLength(1);
    expect(data.incidents[0].id).toBe('inc_1');
  });

  it('POST: 인증 실패 시 401 & 쓰기 0회', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_MISSING: token required'));
    const res = await POST(
      createReq('POST', {
        title: 'DB 지연',
        started_at: '2026-10-06T10:00:00Z',
        ended_at: '2026-10-06T14:00:00Z',
      })
    );
    expect(res.status).toBe(401);
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('POST: title 누락 시 400 & 쓰기 0회', async () => {
    const res = await POST(
      createReq('POST', {
        started_at: '2026-10-06T10:00:00Z',
        ended_at: '2026-10-06T14:00:00Z',
      })
    );
    expect(res.status).toBe(400);
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('POST: ended_at이 started_at보다 앞서면 400 & 쓰기 0회', async () => {
    const res = await POST(
      createReq('POST', {
        title: '시간 오류 장애',
        started_at: '2026-10-06T15:00:00Z',
        ended_at: '2026-10-06T10:00:00Z',
      })
    );
    expect(res.status).toBe(400);
    expect(mockAdd).not.toHaveBeenCalled();
  });

  it('POST: 4시간 장애 등록 시 1일 보상 계산 & 저장', async () => {
    const res = await POST(
      createReq('POST', {
        title: '네트워크 단절',
        started_at: '2026-10-06T10:00:00Z',
        ended_at: '2026-10-06T14:00:00Z', // 4 hours -> 1 day tier (>= 3h)
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.incident.duration_hours).toBe(4);
    expect(data.incident.calculated_days).toBe(1);
    expect(mockAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '네트워크 단절',
        calculated_days: 1,
        duration_hours: 4,
      })
    );
    expect(logAuditEvent).toHaveBeenCalled();
  });

  it('POST: 제외 사유 포함 시 0일 계산 & 저장', async () => {
    const res = await POST(
      createReq('POST', {
        title: '사전 공지 정기 점검',
        started_at: '2026-10-06T00:00:00Z',
        ended_at: '2026-10-06T15:00:00Z', // 15 hours
        exempt_reason: '사전 공지 점검',
      })
    );
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.incident.duration_hours).toBe(15);
    expect(data.incident.calculated_days).toBe(0);
    expect(mockAdd).toHaveBeenCalledWith(
      expect.objectContaining({
        calculated_days: 0,
        exempt_reason: '사전 공지 점검',
      })
    );
  });
});
