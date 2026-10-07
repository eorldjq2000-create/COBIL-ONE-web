import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyTokenWithMfa: vi.fn(),
  checkCompanyModules: vi.fn(),
  checkWritePermission: vi.fn(),
  adminDb: { collection: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({ verifyTokenWithMfa: mocks.verifyTokenWithMfa }));
vi.mock('@/lib/firebaseAdmin', () => ({ adminDb: mocks.adminDb }));
vi.mock('@/lib/subscription/apiModuleGate', () => ({ checkCompanyModules: mocks.checkCompanyModules }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

import { GET, POST } from './route';

const postReq = (body: any) =>
  new NextRequest('http://localhost:3000/api/production/pm', {
    method: 'POST',
    headers: { Authorization: 'Bearer test-token' },
    body: JSON.stringify(body),
  });

describe('/api/production/pm PM1 specifications', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkCompanyModules.mockResolvedValue(true);
  });

  it('POST: 쓰기 권한 없음(canWriteProduction=false) → 403 반환 및 DB 쓰기 0회', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'staff-no-perm',
      decoded: { auth_time: 1000 },
      userData: { company_code: 'COMP-1', role: 'member' },
      status: 200,
    });
    mocks.checkWritePermission.mockResolvedValue(false);
    const updateMock = vi.fn();
    const setMock = vi.fn();
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({ update: updateMock, set: setMock })),
        })),
      })),
    });

    const res = await POST(postReq({ equipment_id: 'EQ-1', performed_date: '2026-09-25' }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe('생산 쓰기 권한(canWriteProduction)이 없습니다.');
    expect(updateMock).toHaveBeenCalledTimes(0);
    expect(setMock).toHaveBeenCalledTimes(0);
  });

  it.each([
    ['2026-13-01', '실재하지 않는 점검일'],
    ['2099-12-31', '오늘 이후'],
    ['2026/09/25', '형식'],
  ])('POST: performed_date 검증 실패(%s) → 400 반환', async (performedDate) => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin-1',
      decoded: { auth_time: 1000 },
      userData: { company_code: 'COMP-1', role: 'admin' },
      status: 200,
    });
    const res = await POST(postReq({ equipment_id: 'EQ-1', performed_date: performedDate }));
    expect(res.status).toBe(400);
  });

  it('POST: interval_type 유효하지 않음(WEEKS) → 400 반환', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin-1',
      decoded: { auth_time: 1000 },
      userData: { company_code: 'COMP-1', role: 'admin' },
      status: 200,
    });
    const res = await POST(postReq({ equipment_id: 'EQ-1', performed_date: '2026-09-25', interval_type: 'WEEKS' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('주기 유형');
  });

  it.each([0, 1.5, 3651])('POST: interval_value 검증 실패(%s) → 400 반환', async (val) => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin-1',
      decoded: { auth_time: 1000 },
      userData: { company_code: 'COMP-1', role: 'admin' },
      status: 200,
    });
    const res = await POST(postReq({ equipment_id: 'EQ-1', performed_date: '2026-09-25', interval_type: 'DAYS', interval_value: val }));
    expect(res.status).toBe(400);
  });

  it('POST: cost 음수(-1) → 400 반환', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin-1',
      decoded: { auth_time: 1000 },
      userData: { company_code: 'COMP-1', role: 'admin' },
      status: 200,
    });
    const res = await POST(postReq({ equipment_id: 'EQ-1', performed_date: '2026-09-25', cost: -1 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('비용');
  });

  it('GET: 이력 없는 설비와 이력 있는 설비 분기 처리 검증', async () => {
    mocks.verifyTokenWithMfa.mockResolvedValue({
      uid: 'admin-1',
      decoded: { auth_time: 1000 },
      userData: { company_code: 'COMP-1', role: 'admin' },
      status: 200,
    });
    mocks.adminDb.collection.mockReturnValue({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          get: vi.fn().mockResolvedValue({
            docs: [
              { id: 'EQ-NO-HISTORY', data: () => ({ name: '신규', pm_interval_type: 'DAYS', pm_interval_value: 90 }) },
              { id: 'EQ-WITH-HISTORY', data: () => ({ name: '기존', last_maintenance_date: '2026-09-01', next_pm_date: '2026-12-01', pm_interval_type: 'DAYS', pm_interval_value: 90 }) },
            ],
          }),
        })),
      })),
    });

    const res = await GET(new NextRequest('http://localhost:3000/api/production/pm', { headers: { Authorization: 'Bearer test-token' } }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.equipments).toHaveLength(2);

    const eqNo = body.equipments.find((e: any) => e.equipment_id === 'EQ-NO-HISTORY');
    expect(eqNo.scheduled).toBe(false);
    expect(eqNo.evaluation).toBeNull();
    expect(eqNo.next_pm_date).toBeNull();
    expect(eqNo.last_maintenance_date).toBeNull();

    const eqWith = body.equipments.find((e: any) => e.equipment_id === 'EQ-WITH-HISTORY');
    expect(eqWith.scheduled).toBe(true);
    expect(eqWith.evaluation).not.toBeNull();
    expect(eqWith.evaluation.status).toBeDefined();
  });
});
