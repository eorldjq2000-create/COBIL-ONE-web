import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {} as any,
}));

const mockVerifyUser = vi.fn();
vi.mock('@/lib/api-auth', () => ({
  verifyUser: (...args: any[]) => mockVerifyUser(...args),
}));

const mockCheckWritePermission = vi.fn();
vi.mock('@/utils/permissions', () => ({
  checkWritePermission: (...args: any[]) => mockCheckWritePermission(...args),
}));

const mockCheckViewPermission = vi.fn();
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: (...args: any[]) => mockCheckViewPermission(...args),
}));

const mockCreateLocation = vi.fn();
const mockListLocations = vi.fn();
const mockUpdateLocation = vi.fn();
vi.mock('@/services/inventory/locationService', () => ({
  createLocation: (...args: any[]) => mockCreateLocation(...args),
  listLocations: (...args: any[]) => mockListLocations(...args),
  updateLocation: (...args: any[]) => mockUpdateLocation(...args),
  LocationServiceError: class LocationServiceError extends Error {
    code: string;
    status: number;
    constructor(code: string, status: number, message: string) {
      super(message);
      this.code = code;
      this.status = status;
    }
  },
}));

import { GET, POST } from './route';
import { PATCH } from './[id]/route';

describe('/api/inventory/locations route tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET: returns 401 when unauthorized', async () => {
    mockVerifyUser.mockResolvedValueOnce({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost/api/inventory/locations?warehouseId=wh1');
    const res = await GET(req);
    expect(res.status).toBe(401);
    expect(mockListLocations).not.toHaveBeenCalled();
  });

  it('GET: returns 400 when warehouseId is missing', async () => {
    mockVerifyUser.mockResolvedValueOnce({ uid: 'u1', userData: { company_code: 'c1', role: 'user' } });
    const req = new NextRequest('http://localhost/api/inventory/locations');
    const res = await GET(req);
    expect(res.status).toBe(400);
    expect(mockListLocations).not.toHaveBeenCalled();
  });

  it('GET: returns 403 when user lacks view permission and calls service 0 times', async () => {
    mockVerifyUser.mockResolvedValueOnce({ uid: 'u1', userData: { company_code: 'c1', role: 'user' } });
    mockCheckViewPermission.mockResolvedValueOnce(false);
    const req = new NextRequest('http://localhost/api/inventory/locations?warehouseId=wh1');
    const res = await GET(req);
    expect(res.status).toBe(403);
    expect(mockListLocations).not.toHaveBeenCalled();
  });

  it('POST: returns 401 when unauthorized', async () => {
    mockVerifyUser.mockResolvedValueOnce({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost/api/inventory/locations', {
      method: 'POST',
      body: JSON.stringify({ warehouse_id: 'wh1', code: 'A-01' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(401);
    expect(mockCreateLocation).not.toHaveBeenCalled();
  });

  it('POST: returns 403 when user lacks write permission and calls service 0 times', async () => {
    mockVerifyUser.mockResolvedValueOnce({ uid: 'u1', userData: { company_code: 'c1', role: 'user' } });
    mockCheckWritePermission.mockResolvedValueOnce(false);
    const req = new NextRequest('http://localhost/api/inventory/locations', {
      method: 'POST',
      body: JSON.stringify({ warehouse_id: 'wh1', code: 'A-01' }),
    });
    const res = await POST(req);
    expect(res.status).toBe(403);
    expect(mockCreateLocation).not.toHaveBeenCalled();
  });

  it('POST: returns 400 on zod validation failure and calls service 0 times', async () => {
    mockVerifyUser.mockResolvedValueOnce({ uid: 'u1', userData: { company_code: 'c1', role: 'admin' } });
    const req = new NextRequest('http://localhost/api/inventory/locations', {
      method: 'POST',
      body: JSON.stringify({ warehouse_id: 'wh1' }), // code missing
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(mockCreateLocation).not.toHaveBeenCalled();
  });

  it('PATCH: returns 401 when unauthorized', async () => {
    mockVerifyUser.mockResolvedValueOnce({ error: 'Unauthorized', status: 401 });
    const req = new NextRequest('http://localhost/api/inventory/locations/loc1', {
      method: 'PATCH',
      body: JSON.stringify({ name: '새 이름' }),
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: 'loc1' }) });
    expect(res.status).toBe(401);
    expect(mockUpdateLocation).not.toHaveBeenCalled();
  });

  it('PATCH: returns 403 when user lacks write permission and calls service 0 times', async () => {
    mockVerifyUser.mockResolvedValueOnce({ uid: 'u1', userData: { company_code: 'c1', role: 'user' } });
    mockCheckWritePermission.mockResolvedValueOnce(false);
    const req = new NextRequest('http://localhost/api/inventory/locations/loc1', {
      method: 'PATCH',
      body: JSON.stringify({ name: '새 이름' }),
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: 'loc1' }) });
    expect(res.status).toBe(403);
    expect(mockUpdateLocation).not.toHaveBeenCalled();
  });

  it('PATCH: returns 400 on zod validation failure (extra unknown strict fields)', async () => {
    mockVerifyUser.mockResolvedValueOnce({ uid: 'u1', userData: { company_code: 'c1', role: 'admin' } });
    const req = new NextRequest('http://localhost/api/inventory/locations/loc1', {
      method: 'PATCH',
      body: JSON.stringify({ unknownField: 123 }),
    });
    const res = await PATCH(req, { params: Promise.resolve({ id: 'loc1' }) });
    expect(res.status).toBe(400);
    expect(mockUpdateLocation).not.toHaveBeenCalled();
  });
});
