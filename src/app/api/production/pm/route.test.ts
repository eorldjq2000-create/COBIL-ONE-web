import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  checkCompanyModules: vi.fn(),
  adminDb: {
    collection: vi.fn(),
  },
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: mocks.verifyTokenWithMfa,
}));

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: mocks.adminDb,
}));

vi.mock('@/lib/subscription/apiModuleGate', () => ({
  checkCompanyModules: mocks.checkCompanyModules,
}));

import { GET, POST } from './route';

describe('/api/production/pm MFA & Auth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
  });

  it('POST: OTP 등록 사용자 + claim 없음 → 401 MFA_REQUIRED 및 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      error: 'MFA_REQUIRED',
      status: 401,
    });
    const updateMock = vi.fn();
    const setMock = vi.fn();
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn((sub: string) => ({
          doc: vi.fn(() => ({
            update: updateMock,
            set: setMock,
          })),
        })),
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/production/pm', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({
        equipment_id: 'EQ-1',
        performed_date: '2026-09-25',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
    const body = await res.json();
    expect(body.error).toBe('MFA_REQUIRED');
    expect(updateMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
  });

  it('POST: OTP 등록 사용자 + claim 일치 → 200 정상 점검 기록 저장', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'staff-1',
      decoded: { auth_time: 1000, mfa_auth_time: 1000, email: 'tech@cobil.com' },
      userData: { company_code: 'COMP-1', role: 'admin' },
      status: 200,
    });
    const updateMock = vi.fn();
    const setMock = vi.fn();
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn((sub: string) => {
          if (sub === 'Equipments') {
            return {
              doc: vi.fn(() => ({
                get: vi.fn().mockResolvedValue({
                  exists: true,
                  data: () => ({ name: '사출기', shots_counter: 5000 }),
                }),
                update: updateMock,
              })),
            };
          }
          return {
            doc: vi.fn(() => ({
              id: 'log-1',
              set: setMock,
            })),
          };
        }),
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/production/pm', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({
        equipment_id: 'EQ-1',
        performed_date: '2026-09-25',
        technician_name: '김엔지니어',
        cost: 200000,
        interval_value: 90,
        interval_type: 'DAYS',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(updateMock).toHaveBeenCalledTimes(1);
    expect(setMock).toHaveBeenCalledTimes(1);
  });

  it('GET: OTP 미등록 사용자 → 200 정상 설비 PM 현황 조회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'staff-1',
      decoded: { auth_time: 1000 },
      userData: { company_code: 'COMP-1' },
      status: 200,
    });
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({ docs: [] }),
        })),
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/production/pm', {
      method: 'GET',
      headers: { Authorization: 'Bearer test-token' },
    });

    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.equipments).toEqual([]);
  });

  it('POST: 구독 미보유(checkCompanyModules=false) → 403 MODULE_NOT_SUBSCRIBED 및 DB 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'staff-1',
      decoded: { auth_time: 1000, mfa_auth_time: 1000 },
      userData: { company_code: 'COMP-1' },
      status: 200,
    });
    mocks.checkCompanyModules.mockResolvedValue(false);
    const updateMock = vi.fn();
    const setMock = vi.fn();
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({
            update: updateMock,
            set: setMock,
          })),
        })),
      })),
    });

    const req = new NextRequest('http://localhost:3000/api/production/pm', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({
        equipment_id: 'EQ-1',
        performed_date: '2026-09-25',
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('MODULE_NOT_SUBSCRIBED');
    expect(updateMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
  });
});

