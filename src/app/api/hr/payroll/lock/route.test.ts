import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { GET, POST } from './route';

describe('Payroll Lock API (/api/hr/payroll/lock)', () => {
  let docStore: Record<string, any>;
  let setMock: any;

  beforeEach(() => {
    vi.clearAllMocks();
    docStore = {};
    setMock = vi.fn(async (data: any, options?: any) => {
      docStore['2026-09'] = options?.merge
        ? { ...(docStore['2026-09'] || {}), ...data }
        : data;
    });

    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((col: string) => ({
        doc: vi.fn((docId: string) => ({
          collection: vi.fn((subCol: string) => ({
            doc: vi.fn((subId: string) => ({
              get: vi.fn(async () => ({
                exists: Boolean(docStore[subId]),
                data: () => docStore[subId],
              })),
              set: setMock,
            })),
          })),
        })),
      })),
    });
  });

  const getReq = (query: string) =>
    new NextRequest(`http://localhost:3000/api/hr/payroll/lock${query}`, { method: 'GET' });

  const postReq = (body: any) =>
    new NextRequest('http://localhost:3000/api/hr/payroll/lock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('일반 직원은 월 마감(POST) 권한 없음 → 403', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-emp',
      userData: { company_code: 'COMP-A', role: 'member', rank: '사원' },
    });

    const res = await POST(postReq({ month: '2026-09', locked: true }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('권한이 없습니다');
    expect(setMock).not.toHaveBeenCalled();
  });

  it('master 또는 대표는 월 마감(POST) 가능 → 200 및 locked: true 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: { company_code: 'COMP-A', role: 'master' },
    });

    const res = await POST(postReq({ month: '2026-09', locked: true }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.locked).toBe(true);
    expect(setMock).toHaveBeenCalledWith(
      expect.objectContaining({
        locked: true,
        locked_by: 'master-1',
      }),
      { merge: true }
    );
  });

  it('대표 직급은 마감 해제(POST) 가능 → 200 및 unlocked_at/by 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'ceo-1',
      userData: { company_code: 'COMP-A', role: 'member', rank: '대표' },
    });

    const res = await POST(postReq({ month: '2026-09', locked: false }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.locked).toBe(false);
    expect(setMock).toHaveBeenCalledWith(
      expect.objectContaining({
        locked: false,
        unlocked_by: 'ceo-1',
      }),
      { merge: true }
    );
  });

  it('GET ?month=YYYY-MM 잠금 상태 정상 반환 (미잠금 시 locked: false, 잠금 후 true)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-1',
      userData: { company_code: 'COMP-A', role: 'member' },
    });

    // 1. 미잠금 상태
    const res1 = await GET(getReq('?month=2026-09'));
    expect(res1.status).toBe(200);
    expect((await res1.json()).locked).toBe(false);

    // 2. 잠금 상태 세팅
    docStore['2026-09'] = {
      locked: true,
      locked_at: '2026-09-30T10:00:00Z',
      locked_by: 'master-1',
    };

    const res2 = await GET(getReq('?month=2026-09'));
    expect(res2.status).toBe(200);
    const data2 = await res2.json();
    expect(data2.locked).toBe(true);
    expect(data2.locked_by).toBe('master-1');
  });

  it('GET 및 POST 파라미터 유효성 검사 (잘못된 month 형식 → 400)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'master-1',
      userData: { company_code: 'COMP-A', role: 'master' },
    });

    const badGet = await GET(getReq('?month=invalid-date'));
    expect(badGet.status).toBe(400);

    const badPost = await POST(postReq({ month: 'invalid-date', locked: true }));
    expect(badPost.status).toBe(400);
  });
});
