import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkViewPermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: mocks.checkViewPermission }));

import { GET } from './route';

const makeReq = () => new NextRequest('http://localhost:3000/api/finance/aging', { method: 'GET' });

describe('/api/finance/aging GET', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('무인증 401 및 조회 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });

    const res = await GET(makeReq());
    expect(res.status).toBe(401);
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('재무 보기 false 사원 403 및 조회 0회', async () => {
    const mockCompanyRef = {
      collection: vi.fn(),
    };
    const mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => mockCompanyRef),
      })),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: {
        uid: 'user-sawon',
        company_code: 'COMP-A',
        role: 'staff',
        rank: '사원',
      },
    });
    mocks.checkViewPermission.mockResolvedValue(false);

    const res = await GET(makeReq());
    expect(res.status).toBe(403);
    expect(mocks.checkViewPermission).toHaveBeenCalledWith(
      'user-sawon',
      'COMP-A',
      'canViewFinance',
      mockDb,
      expect.objectContaining({ uid: 'user-sawon' })
    );
    expect(mockCompanyRef.collection).not.toHaveBeenCalled();
  });

  it('권한 있으면 200 및 응답에 aging.buckets와 totalAr 존재', async () => {
    const ordersSnap = {
      docs: [
        {
          id: 'so-1',
          data: () => ({
            client_id: 'client-1',
            client_name: '고객사A',
            total_amount: 1000000,
            due_date: '2026-10-15',
          }),
        },
      ],
    };
    const collectionsSnap = { docs: [] };
    const journalSnap = { docs: [] };

    const mockCompanyRef = {
      collection: vi.fn((name: string) => {
        if (name === 'SalesOrders') {
          return { get: vi.fn().mockResolvedValue(ordersSnap) };
        }
        if (name === 'Collections') {
          return { get: vi.fn().mockResolvedValue(collectionsSnap) };
        }
        if (name === 'JournalEntries') {
          return {
            where: vi.fn(() => ({
              get: vi.fn().mockResolvedValue(journalSnap),
            })),
          };
        }
        return { get: vi.fn().mockResolvedValue({ docs: [] }) };
      }),
    };

    const mockDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => mockCompanyRef),
      })),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      userData: {
        uid: 'user-manager',
        company_code: 'COMP-A',
        role: 'admin',
      },
    });

    const res = await GET(makeReq());
    expect(res.status).toBe(200);

    const data = await res.json();
    expect(data.aging).toBeDefined();
    expect(Array.isArray(data.aging.buckets)).toBe(true);
    expect(typeof data.aging.totalAr).toBe('number');
  });
});
