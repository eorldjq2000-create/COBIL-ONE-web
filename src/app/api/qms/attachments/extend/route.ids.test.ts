import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const dbCalls = { get: 0, set: 0, update: 0, runTransaction: 0 };
const mockDocs = new Map<string, any>();

const mockTx = {
  get: vi.fn(async (ref: { path: string }) => {
    dbCalls.get++;
    return mockDocs.has(ref.path) ? { exists: true, data: () => mockDocs.get(ref.path) } : { exists: false, data: () => undefined };
  }),
  set: vi.fn(async (ref: { path: string }, data: any) => {
    dbCalls.set++;
    mockDocs.set(ref.path, data);
  }),
  update: vi.fn(async (ref: { path: string }, data: any) => {
    dbCalls.update++;
    mockDocs.set(ref.path, { ...(mockDocs.get(ref.path) || {}), ...data });
  }),
};

const makeDocRef = (path: string) => ({
  path,
  get: vi.fn(async () => mockTx.get({ path })),
  set: vi.fn(async (data: any) => mockTx.set({ path }, data)),
  update: vi.fn(async (data: any) => mockTx.update({ path }, data)),
});

const makeCollRef = (collPath: string) => ({
  doc: vi.fn((id?: string) => makeDocRef(`${collPath}/${id || 'auto-id'}`)),
});

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
  readTokenState: vi.fn(),
  writeConsume: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => ({
    collection: vi.fn((name: string) => ({
      doc: vi.fn((id: string) => ({
        path: `${name}/${id}`,
        collection: vi.fn((sub: string) => makeCollRef(`${name}/${id}/${sub}`)),
      })),
    })),
    runTransaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => {
      dbCalls.runTransaction++;
      return await cb(mockTx);
    }),
  })),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
  checkWritePermission: mocks.checkWritePermission,
}));
vi.mock('@/services/tokens/tokenLedger', () => ({
  readTokenState: mocks.readTokenState,
  writeConsume: mocks.writeConsume,
}));

import { POST } from './route';

const postReq = (body: Record<string, unknown>) =>
  new NextRequest('http://localhost:3000/api/qms/attachments/extend', {
    method: 'POST',
    body: JSON.stringify(body),
  });

describe('POST /api/qms/attachments/extend ids tests', () => {
  const cc = 'COMP-TEST';
  const validUuid = '11111111-2222-4333-8444-555555555555';

  beforeEach(() => {
    vi.clearAllMocks();
    dbCalls.get = 0;
    dbCalls.set = 0;
    dbCalls.update = 0;
    dbCalls.runTransaction = 0;
    mockDocs.clear();
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-1', userData: { company_code: cc, role: 'master' } });
    mocks.readTokenState.mockResolvedValue({ balance: 10000 });
  });

  it('3건 정상 연장 → 기록 update 3회, 차감 1회, 멱등 set 1회, 금액 300', async () => {
    ['insp-1', 'insp-2', 'insp-3'].forEach((id) => {
      mockDocs.set(`Companies/${cc}/qms_inspection_results/${id}`, { created_at: '2020-01-01' });
    });

    const res = await POST(postReq({ ids: ['insp-1', 'insp-2', 'insp-3'], idempotency_key: validUuid }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.deductedCoins).toBe(300);
    expect(json.items).toHaveLength(3);
    expect(dbCalls.update).toBe(3);
    expect(dbCalls.set).toBe(1);
    expect(mocks.writeConsume).toHaveBeenCalledTimes(1);
    expect(mocks.writeConsume).toHaveBeenCalledWith(
      mockTx,
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ amount: 300, type: 'QMS_ATTACHMENT_EXTENSION' })
    );
  });

  it('같은 키 재요청 → 쓰기 0회 및 duplicate 반환', async () => {
    mockDocs.set(`Companies/${cc}/System_Idempotency_Logs/${validUuid}`, { type: 'QMS_RETENTION_EXTEND', ids: ['insp-1'] });
    const res = await POST(postReq({ ids: ['insp-1'], idempotency_key: validUuid }));
    expect(res.status).toBe(200);
    expect((await res.json()).duplicate).toBe(true);
    expect(dbCalls.update).toBe(0);
    expect(dbCalls.set).toBe(0);
    expect(mocks.writeConsume).not.toHaveBeenCalled();
  });

  it('다른 회사의 같은 키는 중복으로 보지 않는다', async () => {
    mockDocs.set(`Companies/COMP-A/System_Idempotency_Logs/${validUuid}`, {
      type: 'QMS_RETENTION_EXTEND',
      ids: ['insp-a1'],
    });

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-b',
      userData: { company_code: 'COMP-B', role: 'master' },
    });
    mockDocs.set('Companies/COMP-B/qms_inspection_results/insp-b1', { created_at: '2020-01-01' });

    const res = await POST(postReq({ ids: ['insp-b1'], idempotency_key: validUuid }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.duplicate).toBeUndefined();
    expect(dbCalls.set).toBe(1);
    expect(mockDocs.has(`Companies/COMP-B/System_Idempotency_Logs/${validUuid}`)).toBe(true);
  });

  it('없는 id 섞임 → 404 + 쓰기 0회', async () => {
    mockDocs.set(`Companies/${cc}/qms_inspection_results/insp-1`, { created_at: '2020-01-01' });
    const res = await POST(postReq({ ids: ['insp-1', 'insp-ghost'], idempotency_key: validUuid }));
    expect(res.status).toBe(404);
    expect(dbCalls.update).toBe(0);
    expect(dbCalls.set).toBe(0);
    expect(mocks.writeConsume).not.toHaveBeenCalled();
  });

  it('잔액 부족 → 402 + 쓰기 0회', async () => {
    mocks.readTokenState.mockResolvedValue({ balance: 50 });
    mockDocs.set(`Companies/${cc}/qms_inspection_results/insp-1`, { created_at: '2020-01-01' });
    const res = await POST(postReq({ ids: ['insp-1'], idempotency_key: validUuid }));
    expect(res.status).toBe(402);
    expect(dbCalls.update).toBe(0);
    expect(dbCalls.set).toBe(0);
    expect(mocks.writeConsume).not.toHaveBeenCalled();
  });

  it('ids 0개·101개 → 400', async () => {
    expect((await POST(postReq({ ids: [], idempotency_key: validUuid }))).status).toBe(400);
    const ids101 = Array.from({ length: 101 }, (_, i) => `id-${i}`);
    expect((await POST(postReq({ ids: ids101, idempotency_key: validUuid }))).status).toBe(400);
  });

  it('키 없음 → 400', async () => {
    expect((await POST(postReq({ ids: ['insp-1'] }))).status).toBe(400);
    expect((await POST(postReq({ ids: ['insp-1'], idempotency_key: 'invalid' }))).status).toBe(400);
  });

  it('권한 없음 → 403 + 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'staff-1', userData: { company_code: cc, role: 'staff' } });
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(postReq({ ids: ['insp-1'], idempotency_key: validUuid }));
    expect(res.status).toBe(403);
    expect(dbCalls.runTransaction).toBe(0);
    expect(dbCalls.update).toBe(0);
    expect(dbCalls.set).toBe(0);
    expect(mocks.writeConsume).not.toHaveBeenCalled();
  });
});
