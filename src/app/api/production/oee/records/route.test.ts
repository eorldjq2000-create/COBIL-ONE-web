import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const {
  mockVerifyUser, mockCheckWritePermission, mockDocSet, mockDbInstance,
  mockEquipmentsCollection, mockMicroStopsCollection, mockOeeRecordsCollection,
} = vi.hoisted(() => {
  const mockVerifyUser = vi.fn();
  const mockCheckWritePermission = vi.fn();
  const mockDocSet = vi.fn().mockResolvedValue(undefined);
  const mockEqDoc = { exists: true, data: () => ({ name: '사출성형기 1호' }) };
  const mockEquipmentsCollection = { doc: vi.fn().mockReturnValue({ get: vi.fn().mockResolvedValue(mockEqDoc) }) };
  const mockMicroStopsCollection = {
    where: vi.fn().mockReturnValue({
      get: vi.fn().mockResolvedValue({
        docs: [{ data: () => ({ equipment_id: 'EQ-01', loss_seconds: 180, occurred_at: '2026-10-08T05:00:00.000Z' }) }],
      }),
    }),
  };
  const mockOeeRecordsCollection = {
    doc: vi.fn().mockReturnValue({ set: mockDocSet }),
    where: vi.fn().mockReturnValue({
      get: vi.fn().mockResolvedValue({
        docs: [{
          id: 'EQ-01_2026-10-07',
          data: () => ({ date: '2026-10-07', equipment_id: 'EQ-01', ideal_cycle_seconds: 15, planned_minutes: 480, oeePercent: 85.5 }),
        }],
      }),
    }),
  };

  const mockCompanyDoc = {
    collection: vi.fn().mockImplementation((name: string) => {
      if (name === 'Equipments') return mockEquipmentsCollection;
      if (name === 'MicroStops') return mockMicroStopsCollection;
      if (name === 'OeeRecords') return mockOeeRecordsCollection;
      return { doc: vi.fn(), where: vi.fn() };
    }),
  };

  const mockDbInstance = {
    collection: vi.fn().mockImplementation((name: string) =>
      name === 'Companies' ? { doc: vi.fn().mockReturnValue(mockCompanyDoc) } : { doc: vi.fn() }
    ),
  };

  return { mockVerifyUser, mockCheckWritePermission, mockDocSet, mockDbInstance, mockEquipmentsCollection, mockMicroStopsCollection, mockOeeRecordsCollection };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mockVerifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDbInstance }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mockCheckWritePermission }));

import { GET, POST } from './route';

describe('production/oee/records route tests', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  const validPayload = {
    equipment_id: 'EQ-01', date: '2026-10-08', planned_minutes: 480,
    downtime_minutes: 30, ideal_cycle_seconds: 12.5, total_pieces: 1000, good_pieces: 950,
  };

  it('returns 403 and performs 0 writes when user lacks production write permission', async () => {
    mockVerifyUser.mockResolvedValue({ uid: 'user_w', userData: { company_code: 'COMP_A', role: 'employee' }, status: 200 });
    mockCheckWritePermission.mockResolvedValue(false);
    const req = new NextRequest('http://localhost:3000/api/production/oee/records', { method: 'POST', body: JSON.stringify(validPayload) });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('returns 400 and performs 0 writes when payload validation fails', async () => {
    mockVerifyUser.mockResolvedValue({ uid: 'user_a', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 });
    const req = new NextRequest('http://localhost:3000/api/production/oee/records', { method: 'POST', body: JSON.stringify({ ...validPayload, planned_minutes: 0 }) });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('returns 404 when equipment does not exist', async () => {
    mockVerifyUser.mockResolvedValue({ uid: 'user_a', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 });
    mockEquipmentsCollection.doc.mockReturnValueOnce({ get: vi.fn().mockResolvedValue({ exists: false, data: () => null }) });
    const req = new NextRequest('http://localhost:3000/api/production/oee/records', { method: 'POST', body: JSON.stringify(validPayload) });
    const res = await POST(req);
    expect(res.status).toBe(404);
    expect(mockDocSet).not.toHaveBeenCalled();
  });

  it('saves record with doc ID {equipment_id}_{date} and calculated oeePercent on success', async () => {
    mockVerifyUser.mockResolvedValue({ uid: 'user_a', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 });
    mockEquipmentsCollection.doc.mockReturnValueOnce({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ name: '사출성형기 1호' }) }) });
    const req = new NextRequest('http://localhost:3000/api/production/oee/records', { method: 'POST', body: JSON.stringify(validPayload) });
    const res = await POST(req);
    expect(res.status).toBe(200);
    expect(mockOeeRecordsCollection.doc).toHaveBeenCalledWith('EQ-01_2026-10-08');
    expect(mockDocSet).toHaveBeenCalled();
    const saved = mockDocSet.mock.calls[0][0];
    expect(saved.equipment_id).toBe('EQ-01');
    expect(saved.equipment_name).toBe('사출성형기 1호');
    expect(typeof saved.oeePercent).toBe('number');
  });

  it('returns 400 when GET days is 0 or 91', async () => {
    mockVerifyUser.mockResolvedValue({ uid: 'user_a', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 });
    const res0 = await GET(new NextRequest('http://localhost:3000/api/production/oee/records?days=0'));
    expect(res0.status).toBe(400);
    const res91 = await GET(new NextRequest('http://localhost:3000/api/production/oee/records?days=91'));
    expect(res91.status).toBe(400);
  });

  it('returns prefill response keys: downtime_minutes, ideal_cycle_seconds, planned_minutes', async () => {
    mockVerifyUser.mockResolvedValue({ uid: 'user_a', userData: { company_code: 'COMP_A', role: 'admin' }, status: 200 });
    const req = new NextRequest('http://localhost:3000/api/production/oee/records?prefill=1&equipment_id=EQ-01&date=2026-10-08');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.downtime_minutes).toBe(3);
    expect(data.ideal_cycle_seconds).toBe(15);
    expect(data.planned_minutes).toBe(480);
  });
});
