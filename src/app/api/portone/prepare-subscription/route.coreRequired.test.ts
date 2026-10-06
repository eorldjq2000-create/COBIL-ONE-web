import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';
import { refDelegatingTx } from '@/lib/billing/testing/refTx';

const postReq = (body: any) =>
  new NextRequest('http://localhost/api/portone/prepare-subscription', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/portone/prepare-subscription — BASE-REQ core 필수', () => {
  let mockCreate: any, mockSet: any, mockUpdate: any;

  const setupDb = (activeModules: Record<string, unknown>) => {
    mockCreate = vi.fn();
    mockSet = vi.fn();
    mockUpdate = vi.fn();
    mocks.getAdminDb.mockReturnValue({
      runTransaction: async (cb: any) => cb(refDelegatingTx()),
      collection: (col: string) => ({
        where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })),
        doc: (id: string) => {
          if (col === 'SystemConfig') return { get: vi.fn().mockResolvedValue({ exists: true, data: () => ({}) }) };
          if (col === 'Companies') return {
            get: async () => ({ id: id || 'AUTH_COMPANY', exists: true, data: () => ({ serviceCredits: 0, activeModules }) }),
            update: mockUpdate,
            collection: vi.fn(() => ({ where: vi.fn(() => ({ get: vi.fn().mockResolvedValue({ docs: [] }) })) })),
          };
          if (col === 'PendingPayments') return { create: mockCreate, set: mockSet, update: mockUpdate, get: vi.fn().mockResolvedValue({ exists: false }) };
          return { get: vi.fn().mockResolvedValue({ exists: false }) };
        },
      }),
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ uid: 'user_master', userData: { company_code: 'AUTH_COMPANY', role: 'master' } });
  });

  it('core 미선택 + 회사 core 없음 → 400 CORE_MODULE_REQUIRED, Firestore 쓰기 0회', async () => {
    setupDb({});
    const res = await POST(postReq({ selectedModules: { sales: true } }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('CORE_MODULE_REQUIRED');
    expect(mockCreate).toHaveBeenCalledTimes(0);
    expect(mockSet).toHaveBeenCalledTimes(0);
    expect(mockUpdate).toHaveBeenCalledTimes(0);
  });

  it('core 미선택 + 회사 core ACTIVE → 400 아님(기존 흐름 진행)', async () => {
    setupDb({ core: { status: 'ACTIVE' } });
    const res = await POST(postReq({ selectedModules: { sales: true } }));
    expect(res.status).not.toBe(400);
    expect(res.status === 200 || res.status === 409).toBe(true);
  });
});
