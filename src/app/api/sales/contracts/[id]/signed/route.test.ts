import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkView: vi.fn(),
  checkWrite: vi.fn(),
  readBranchSwitch: vi.fn(),
  canSeeDoc: vi.fn(),
  toKstDateString: vi.fn(() => '2026-10-15'),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: m.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: m.checkWrite }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: m.checkView }));
vi.mock('@/lib/branch/serverScope', () => ({ readBranchSwitch: m.readBranchSwitch }));
vi.mock('@/lib/branch/branchScope', () => ({
  canSeeDoc: m.canSeeDoc,
  HQ_BRANCH_UID: 'HQ',
  normalizeBranchValue: (v: any) => v || null,
}));
vi.mock('@/lib/kst', () => ({ toKstDateString: m.toKstDateString }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' },
}));

let writesCount = 0;
let lastUpdateData: any = null;
const store = new Map<string, any>();

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => ({
    collection: (col: string) => ({
      doc: (docId: string) => {
        const p = `${col}/${docId}`;
        return {
          id: docId,
          path: p,
          get: vi.fn(async () => ({
            exists: store.has(p),
            data: () => store.get(p),
            id: docId,
          })),
          update: vi.fn(async (d: any) => {
            writesCount++;
            lastUpdateData = d;
            store.set(p, { ...(store.get(p) || {}), ...d });
          }),
          collection: (sub: string) => ({
            doc: (subId: string) => {
              const sp = `${p}/${sub}/${subId}`;
              return {
                id: subId,
                path: sp,
                get: vi.fn(async () => ({
                  exists: store.has(sp),
                  data: () => store.get(sp),
                  id: subId,
                })),
                update: vi.fn(async (d: any) => {
                  writesCount++;
                  lastUpdateData = d;
                  store.set(sp, { ...(store.get(sp) || {}), ...d });
                }),
              };
            },
          }),
        };
      },
    }),
  }),
}));

import { PATCH } from './route';

describe('PATCH /api/sales/contracts/[id]/signed — 서명일 기록 API', () => {
  const patchReq = (body: unknown) =>
    new NextRequest('http://x/api/sales/contracts/SC1/signed', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    store.clear();
    writesCount = 0;
    lastUpdateData = null;

    m.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u1',
      userData: { company_code: 'CC1', role: 'staff' },
    });
    m.checkView.mockResolvedValue(true);
    m.checkWrite.mockResolvedValue(true);
    m.readBranchSwitch.mockResolvedValue(false);
    m.canSeeDoc.mockReturnValue(true);

    store.set('Companies/CC1/SalesContracts/SC1', {
      contract_no: 'SC-001',
      status: 'ACTIVE',
      signed_on: null,
    });
  });

  it('조회 권한만 있으면 403 CONTRACT_FORBIDDEN·쓰기 0회', async () => {
    m.checkWrite.mockResolvedValue(false);
    const res = await PATCH(patchReq({ signed_on: '2026-10-15' }), { params: Promise.resolve({ id: 'SC1' }) });
    expect(res.status).toBe(403);
    const data = await res.json();
    expect(data.code).toBe('CONTRACT_FORBIDDEN');
    expect(writesCount).toBe(0);
  });

  it('내일 날짜 400 INVALID_SIGNED_DATE·쓰기 0회', async () => {
    const res = await PATCH(patchReq({ signed_on: '2026-10-16' }), { params: Promise.resolve({ id: 'SC1' }) });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_SIGNED_DATE');
    expect(writesCount).toBe(0);
  });

  it('형식 오류 400 INVALID_SIGNED_DATE·쓰기 0회', async () => {
    const res = await PATCH(patchReq({ signed_on: 'not-a-date' }), { params: Promise.resolve({ id: 'SC1' }) });
    expect(res.status).toBe(400);
    const data = await res.json();
    expect(data.code).toBe('INVALID_SIGNED_DATE');
    expect(writesCount).toBe(0);
  });

  it('null로 지우기 200 OK & update 4키 정확 일치', async () => {
    const res = await PATCH(patchReq({ signed_on: null }), { params: Promise.resolve({ id: 'SC1' }) });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
    expect(data.signed_on).toBeNull();
    expect(writesCount).toBe(1);

    expect(Object.keys(lastUpdateData).sort()).toEqual([
      'signed_on',
      'signed_recorded_at',
      'signed_recorded_by',
      'updated_at',
    ].sort());
    expect(lastUpdateData.signed_on).toBeNull();
    expect(lastUpdateData.signed_recorded_by).toBe('u1');
  });

  it('해지된 계약도 200 OK 허용 & update 4키 단언', async () => {
    store.get('Companies/CC1/SalesContracts/SC1').status = 'TERMINATED';
    const res = await PATCH(patchReq({ signed_on: '2026-10-10' }), { params: Promise.resolve({ id: 'SC1' }) });
    expect(res.status).toBe(200);
    expect(writesCount).toBe(1);
    expect(lastUpdateData.signed_on).toBe('2026-10-10');
  });
});
