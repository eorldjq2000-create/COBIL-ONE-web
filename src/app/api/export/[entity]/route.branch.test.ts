import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const verifyUser = vi.fn();
  const checkRateLimit = vi.fn();
  const checkViewPermission = vi.fn();
  const companyDocGet = vi.fn();
  const collectionGet = vi.fn();

  const targetCol: any = {
    limit: vi.fn().mockImplementation(() => ({
      get: collectionGet,
    })),
  };

  const companyDoc = {
    get: companyDocGet,
    collection: vi.fn().mockReturnValue(targetCol),
  };

  const dbInstance = {
    collection: vi.fn().mockImplementation((name: string) =>
      name === 'Companies' ? { doc: vi.fn().mockReturnValue(companyDoc) } : { doc: vi.fn() }
    ),
  };

  return {
    verifyUser,
    checkRateLimit,
    checkViewPermission,
    companyDocGet,
    collectionGet,
    companyDoc,
    dbInstance,
  };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: mocks.checkRateLimit }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mocks.dbInstance }));

import { GET } from './route';

describe('GET /api/export/[entity] branch isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkRateLimit.mockResolvedValue({ success: true, remaining: 10 });
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: true }),
    });
  });

  it('1) 스위치 꺼짐 + 지점 직원 → 전 행(지금과 동일)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', uid: 'u1', role: 'employee', branch_uid: 'B1' },
    });
    mocks.companyDocGet.mockResolvedValue({
      exists: true,
      data: () => ({ branch_isolation: false }),
    });
    mocks.collectionGet.mockResolvedValue({
      docs: [
        { id: 'so-1', data: () => ({ order_number: 'SO-B1', branch_uid: 'B1' }) },
        { id: 'so-2', data: () => ({ order_number: 'SO-B2', branch_uid: 'B2' }) },
        { id: 'so-3', data: () => ({ order_number: 'SO-COM', branch_uid: '공통' }) },
      ],
    });

    const req = new NextRequest('http://localhost/api/export/sales-orders?format=csv');
    const res = await GET(req, { params: Promise.resolve({ entity: 'sales-orders' }) });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('SO-B1');
    expect(body).toContain('SO-B2');
    expect(body).toContain('SO-COM');
  });

  it('2) 스위치 켜짐 + B1 지점 직원 + SalesOrders(B1·B2·공통·필드 없음) → B1·공통만', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', uid: 'u1', role: 'employee', branch_uid: 'B1' },
    });
    mocks.collectionGet.mockResolvedValue({
      docs: [
        { id: 'so-1', data: () => ({ order_number: 'SO-B1', branch_uid: 'B1' }) },
        { id: 'so-2', data: () => ({ order_number: 'SO-B2', branch_uid: 'B2' }) },
        { id: 'so-3', data: () => ({ order_number: 'SO-COM', branch_uid: '공통' }) },
        { id: 'so-4', data: () => ({ order_number: 'SO-NONE' }) },
      ],
    });

    const req = new NextRequest('http://localhost/api/export/sales-orders?format=csv');
    const res = await GET(req, { params: Promise.resolve({ entity: 'sales-orders' }) });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('SO-B1');
    expect(body).not.toContain('SO-B2');
    expect(body).toContain('SO-COM');
    expect(body).not.toContain('SO-NONE');
  });

  it('3) 켜짐 + 이사 → 전 행', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', uid: 'u1', role: 'employee', rank: '이사', branch_uid: 'B1' },
    });
    mocks.collectionGet.mockResolvedValue({
      docs: [
        { id: 'so-1', data: () => ({ order_number: 'SO-B1', branch_uid: 'B1' }) },
        { id: 'so-2', data: () => ({ order_number: 'SO-B2', branch_uid: 'B2' }) },
        { id: 'so-3', data: () => ({ order_number: 'SO-COM', branch_uid: '공통' }) },
        { id: 'so-4', data: () => ({ order_number: 'SO-NONE' }) },
      ],
    });

    const req = new NextRequest('http://localhost/api/export/sales-orders?format=csv');
    const res = await GET(req, { params: Promise.resolve({ entity: 'sales-orders' }) });
    expect(res.status).toBe(200);
    const body = await res.text();
    expect(body).toContain('SO-B1');
    expect(body).toContain('SO-B2');
    expect(body).toContain('SO-COM');
    expect(body).toContain('SO-NONE');
  });

  it('4) 켜짐 + Clients 엔터티 → 필터 없음·Companies 읽기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', uid: 'u1', role: 'admin', branch_uid: 'B1' },
    });
    mocks.collectionGet.mockResolvedValue({
      docs: [
        { id: 'c-1', data: () => ({ client_name: '고객사1', branch_uid: 'B1' }) },
        { id: 'c-2', data: () => ({ client_name: '고객사2', branch_uid: 'B2' }) },
      ],
    });

    const req = new NextRequest('http://localhost/api/export/clients?format=csv');
    const res = await GET(req, { params: Promise.resolve({ entity: 'clients' }) });
    expect(res.status).toBe(200);
    expect(mocks.companyDocGet).toHaveBeenCalledTimes(0);
    const body = await res.text();
    expect(body).toContain('고객사1');
    expect(body).toContain('고객사2');
  });

  it('5) 필터 후 0행이면 헤더만', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: { company_code: 'COMP_A', uid: 'u1', role: 'employee', branch_uid: 'B1' },
    });
    mocks.collectionGet.mockResolvedValue({
      docs: [
        { id: 'so-2', data: () => ({ order_number: 'SO-B2', branch_uid: 'B2' }) },
        { id: 'so-4', data: () => ({ order_number: 'SO-NONE' }) },
      ],
    });

    const req = new NextRequest('http://localhost/api/export/sales-orders?format=csv');
    const res = await GET(req, { params: Promise.resolve({ entity: 'sales-orders' }) });
    expect(res.status).toBe(200);
    const body = (await res.text()).replace(/^\uFEFF/, '').trim();
    const lines = body.split('\r\n');
    expect(lines.length).toBe(1);
    expect(lines[0]).toContain('수주번호');
  });
});
