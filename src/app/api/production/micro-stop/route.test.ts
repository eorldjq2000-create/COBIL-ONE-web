import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockVerifyUser, mockCheckWritePermission, mockDocSet, mockDbInstance, mockEquipmentsCollection, mockMicroStopsCollection,
} = vi.hoisted(() => {
  const mockVerifyUser = vi.fn();
  const mockCheckWritePermission = vi.fn();
  const mockDocSet = vi.fn().mockResolvedValue(undefined);
  const mockEqDoc = { exists: true, data: () => ({ name: '사출성형기 1호기' }) };
  const mockEquipmentsCollection = { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue(mockEqDoc) }) };
  const mockMicroStopsCollection = { doc: vi.fn().mockReturnValue({ id: 'ms_new_123', set: mockDocSet }) };
  const mockCompanyDoc = {
    collection: vi.fn().mockImplementation((name: string) => {
      if (name === 'Equipments') return mockEquipmentsCollection;
      if (name === 'MicroStops') return mockMicroStopsCollection;
      return { doc: vi.fn() };
    }),
  };
  const mockDbInstance = { collection: vi.fn().mockImplementation((name: string) => name === 'Companies' ? { doc: vi.fn().mockReturnValue(mockCompanyDoc) } : { doc: vi.fn() }) };
  return { mockVerifyUser, mockCheckWritePermission, mockDocSet, mockDbInstance, mockEquipmentsCollection, mockMicroStopsCollection };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mockVerifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDbInstance, adminDb: mockDbInstance, getAdminApp: vi.fn() }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mockCheckWritePermission }));

import { POST } from './route';

describe('production/micro-stop route tests', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('returns 401 and performs 0 writes when unauthenticated', async () => {
    mockVerifyUser.mockResolvedValue({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost:3000/api/production/micro-stop', {
      method: 'POST',
      body: JSON.stringify({ equipment_id: 'EQ-01', loss_seconds: 60, reason: '일시 정지' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('returns 403 and performs 0 writes when user lacks production write permission', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'user_sales',
      userData: { company_code: 'COMP_A', role: 'employee' },
      status: 200,
    });
    mockCheckWritePermission.mockResolvedValue(false);

    const req = new NextRequest('http://localhost:3000/api/production/micro-stop', {
      method: 'POST',
      headers: { Authorization: 'Bearer token' },
      body: JSON.stringify({ equipment_id: 'EQ-01', loss_seconds: 60, reason: '일시 정지' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('returns 400 and performs 0 writes when equipment does not exist', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'user_prod',
      userData: { company_code: 'COMP_A', role: 'admin' },
      status: 200,
    });
    mockEquipmentsCollection.doc.mockReturnValueOnce({ get: vi.fn().mockResolvedValue({ exists: false, data: () => null }) });

    const req = new NextRequest('http://localhost:3000/api/production/micro-stop', {
      method: 'POST',
      headers: { Authorization: 'Bearer token' },
      body: JSON.stringify({ equipment_id: 'NON_EXISTENT_EQ', loss_seconds: 60, reason: '설비 고장' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('등록된 설비를 찾을 수 없습니다');
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('returns 400 and performs 0 writes for invalid loss_seconds: 0, 1.5, 86401', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'user_prod',
      userData: { company_code: 'COMP_A', role: 'master' },
      status: 200,
    });

    for (const loss of [0, 1.5, 86401]) {
      const req = new NextRequest('http://localhost:3000/api/production/micro-stop', {
        method: 'POST',
        headers: { Authorization: 'Bearer token' },
        body: JSON.stringify({ equipment_id: 'EQ-01', loss_seconds: loss, reason: '테스트' }),
      });
      const res = await POST(req);
      expect(res.status).toBe(400);
      expect(mockDocSet).not.toHaveBeenCalled();
    }
  });

  it('returns 200 and saves 1 record to MicroStops with company_code from token only', async () => {
    mockVerifyUser.mockResolvedValue({
      uid: 'prod_worker_1',
      userData: { company_code: 'COMP_REAL', role: 'employee', user_name: '김생산' },
      status: 200,
    });
    mockCheckWritePermission.mockResolvedValue(true);
    mockEquipmentsCollection.doc.mockReturnValueOnce({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ name: '2호 프레스기' }) }) });

    const req = new NextRequest('http://localhost:3000/api/production/micro-stop', {
      method: 'POST',
      headers: { Authorization: 'Bearer token' },
      body: JSON.stringify({
        company_code: 'COMP_FAKE_ATTACK',
        equipment_id: 'EQ-PRESS-02',
        loss_seconds: 180,
        reason: '금형 이물질 감지로 인한 일시 정지',
        occurred_at: '2026-09-25T01:30:00.000Z',
      }),
    });
    const res = await POST(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.id).toBe('ms_new_123');
    expect(body.equipment_id).toBe('EQ-PRESS-02');
    expect(body.loss_seconds).toBe(180);
    expect(body.time).toBe('10:30');
    expect(mockDocSet).toHaveBeenCalledTimes(1);
    expect(mockDocSet).toHaveBeenCalledWith(expect.objectContaining({
      equipment_id: 'EQ-PRESS-02',
      equipment_name: '2호 프레스기',
      loss_seconds: 180,
      reason: '금형 이물질 감지로 인한 일시 정지',
      time: '10:30',
      created_by: 'prod_worker_1',
    }));
  });
});
