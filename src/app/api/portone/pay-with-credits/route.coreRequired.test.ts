import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';
import { POST } from './route';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' } }));

const CC = 'COMP-CORE-TEST';

describe('POST /api/portone/pay-with-credits — BASE-REQ core 필수', () => {
  const postReq = (b: any) =>
    POST(new NextRequest('http://localhost/api/portone/pay-with-credits', { method: 'POST', body: JSON.stringify(b) }));

  const setupDb = (activeModules: Record<string, unknown>) => {
    const db = createFakeDb({
      [`Companies/${CC}`]: { serviceCredits: 100000, activeModules },
      'Users/master-uid': { company_code: CC, role: 'master' },
    });
    mocks.getAdminDb.mockReturnValue({ collection: db.collection, runTransaction: db.runTransaction });
    return db;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ uid: 'master-uid', userData: { company_code: CC, role: 'master' } });
  });

  it('core 미선택 + 회사 core 없음 → 400 CORE_MODULE_REQUIRED, Firestore 쓰기 0회, 크레딧 차감 0회', async () => {
    const db = setupDb({});
    const res = await postReq({ selectedModules: { sales: true }, idempotencyKey: 'k-core-missing' });
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toBe('CORE_MODULE_REQUIRED');
    expect(db.writes).toHaveLength(0);
    expect(db.store.get(`Companies/${CC}`)?.serviceCredits).toBe(100000);
  });

  it('core 미선택 + 회사 core ACTIVE → 400 아님(기존 흐름 진행)', async () => {
    const db = setupDb({ core: { status: 'ACTIVE' } });
    const res = await postReq({ selectedModules: { sales: true }, idempotencyKey: 'k-core-active' });
    expect(res.status).not.toBe(400);
    // 기존 흐름 진행(200 성공 또는 다른 코드) — CORE_MODULE_REQUIRED는 아님
    const json = await res.json();
    expect(json.error).not.toBe('CORE_MODULE_REQUIRED');
  });
});
