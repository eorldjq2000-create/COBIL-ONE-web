import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  isCodefCardEnabledFor: vi.fn(),
  getConnectionDoc: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/codef/codefConfig', () => ({ isCodefCardEnabledFor: mocks.isCodefCardEnabledFor }));
vi.mock('@/lib/codef/codefConnectionStore', () => ({ getConnectionDoc: mocks.getConnectionDoc }));

import { GET } from './route';

describe('GET /api/settings/integrations (PX-6 parcel contracts & permissions)', () => {
  let docGetMock: any;
  const readPaths: string[] = [];

  beforeEach(() => {
    vi.clearAllMocks();
    readPaths.length = 0;
    docGetMock = vi.fn((path: string) => {
      readPaths.push(path);
      return Promise.resolve({ exists: false, data: () => null });
    });
    mocks.getAdminDb.mockReturnValue({
      doc: vi.fn((path: string) => ({
        get: () => docGetMock(path),
      })),
    });
    mocks.isCodefCardEnabledFor.mockResolvedValue(false);
    mocks.getConnectionDoc.mockResolvedValue(null);
  });

  const req = () => new NextRequest('http://localhost:3000/api/settings/integrations', { method: 'GET' });

  it('1. 권한 판정 4행: 최상위 canManageSettings 거부(403, DB읽기 0), custom_permissions 허용(200)', async () => {
    // 1-1. staff + top-level canManageSettings -> 403, 0 reads
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'u1', userData: { company_code: 'COMP_1', role: 'staff', canManageSettings: true },
    });
    let res = await GET(req());
    expect(res.status).toBe(403);
    expect(docGetMock).not.toHaveBeenCalled();

    // 1-2. staff + custom_permissions.canManageSettings: true -> 200
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'u2', userData: { company_code: 'COMP_1', role: 'staff', custom_permissions: { canManageSettings: true } },
    });
    res = await GET(req());
    expect(res.status).toBe(200);

    // 1-3. admin -> 200
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'u3', userData: { company_code: 'COMP_1', role: 'admin' },
    });
    res = await GET(req());
    expect(res.status).toBe(200);

    // 1-4. viewer -> 403
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'u4', userData: { company_code: 'COMP_1', role: 'viewer' },
    });
    res = await GET(req());
    expect(res.status).toBe(403);
  });

  it('2. 계약 5칸 혼합 읽기 및 approved_contracts 카운트 검증', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'u-admin', userData: { company_code: 'COMP_1', role: 'admin' },
    });

    const contractsDb: Record<string, any> = {
      'Companies/COMP_1/CarrierContracts/EPOST': { active: true, approval: 'APPROVED' },
      'Companies/COMP_1/CarrierContracts/CJ': { active: true, approval: 'PENDING' },
      'Companies/COMP_1/CarrierContracts/HANJIN': { active: false, approval: 'APPROVED' },
      'Companies/COMP_1/CarrierContracts/LOTTE': { active: true, approval: 'REJECTED' },
    };

    docGetMock.mockImplementation((path: string) => {
      readPaths.push(path);
      if (path in contractsDb) {
        return Promise.resolve({ exists: true, data: () => contractsDb[path] });
      }
      return Promise.resolve({ exists: false, data: () => null });
    });

    const res = await GET(req());
    expect(res.status).toBe(200);
    const body = await res.json();
    const parcelRow = body.rows.find((r: any) => r.id === 'parcel');
    expect(parcelRow.parcel.approved_contracts).toBe(1);

    const expectedPaths = [
      'Companies/COMP_1/CarrierContracts/EPOST',
      'Companies/COMP_1/CarrierContracts/CJ',
      'Companies/COMP_1/CarrierContracts/HANJIN',
      'Companies/COMP_1/CarrierContracts/LOTTE',
      'Companies/COMP_1/CarrierContracts/LOGEN',
    ];
    for (const p of expectedPaths) {
      expect(readPaths).toContain(p);
    }
  });

  it('3. 조회 업체 4행 및 비밀값 미노출 검증', async () => {
    const SECRET_KEY = 'secret-carrier-api-key-999';
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'u-master', userData: { company_code: 'COMP_1', role: 'master' },
    });

    // 3-1. taekbae API key -> taekbae, CONNECTED
    docGetMock.mockImplementation((p: string) => {
      if (p === 'system_config/global_apis') {
        return Promise.resolve({ exists: true, data: () => ({ tracking_enabled: true, tracking_api_key: SECRET_KEY }) });
      }
      return Promise.resolve({ exists: false, data: () => null });
    });
    let res = await GET(req());
    let text = await res.text();
    expect(text).not.toContain(SECRET_KEY);
    let json = JSON.parse(text);
    let parcel = json.rows.find((r: any) => r.id === 'parcel');
    expect(parcel.state).toBe('CONNECTED');
    expect(parcel.parcel.tracking_provider).toBe('taekbae');

    // 3-2. sweettracker + key -> sweettracker, CONNECTED
    docGetMock.mockImplementation((p: string) => {
      if (p === 'system_config/global_apis') {
        return Promise.resolve({
          exists: true,
          data: () => ({ tracking_enabled: true, tracking_provider: 'sweettracker', sweettracker_api_key: 'sweet-key' }),
        });
      }
      return Promise.resolve({ exists: false, data: () => null });
    });
    res = await GET(req());
    json = await res.json();
    parcel = json.rows.find((r: any) => r.id === 'parcel');
    expect(parcel.state).toBe('CONNECTED');
    expect(parcel.parcel.tracking_provider).toBe('sweettracker');

    // 3-3. sweettracker + missing sweet key -> null, NOT_CONNECTED
    docGetMock.mockImplementation((p: string) => {
      if (p === 'system_config/global_apis') {
        return Promise.resolve({
          exists: true,
          data: () => ({ tracking_enabled: true, tracking_provider: 'sweettracker', tracking_api_key: 'taekbae-key' }),
        });
      }
      return Promise.resolve({ exists: false, data: () => null });
    });
    res = await GET(req());
    json = await res.json();
    parcel = json.rows.find((r: any) => r.id === 'parcel');
    expect(parcel.state).toBe('NOT_CONNECTED');
    expect(parcel.parcel.tracking_provider).toBeNull();

    // 3-4. tracking_enabled false -> null, NOT_CONNECTED
    docGetMock.mockImplementation((p: string) => {
      if (p === 'system_config/global_apis') {
        return Promise.resolve({ exists: true, data: () => ({ tracking_enabled: false, tracking_api_key: 'key' }) });
      }
      return Promise.resolve({ exists: false, data: () => null });
    });
    res = await GET(req());
    json = await res.json();
    parcel = json.rows.find((r: any) => r.id === 'parcel');
    expect(parcel.state).toBe('NOT_CONNECTED');
    expect(parcel.parcel.tracking_provider).toBeNull();

    // 5. Total rows length at least 12
    expect(json.rows.length).toBeGreaterThanOrEqual(12);
  });
});
