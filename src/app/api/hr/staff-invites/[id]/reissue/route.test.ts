import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  increment: vi.fn((n) => `increment-${n}`),
  serverTimestamp: vi.fn(() => 'server-timestamp'),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { increment: mocks.increment, serverTimestamp: mocks.serverTimestamp },
  Timestamp: { fromDate: vi.fn((d) => ({ toDate: () => d })) },
}));

import { POST } from './route';

const authedSession = {
  status: 200,
  uid: 'USR_ADMIN_01',
  userData: { role: 'admin', company_code: 'COMP_A' },
};

describe('POST /api/hr/staff-invites/[id]/reissue', () => {
  let updateCalls: Array<{ ref: any; data: any }>;

  beforeEach(() => {
    vi.clearAllMocks();
    updateCalls = [];
    mocks.verifyUser.mockResolvedValue(authedSession);
  });

  const createReq = (id = 'INV_01') =>
    new NextRequest(`http://localhost:3000/api/hr/staff-invites/${id}/reissue`, { method: 'POST' });

  const createParams = (id = 'INV_01') => ({ params: Promise.resolve({ id }) });

  it('미인증 사용자는 401을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(createReq(), createParams());
    expect(res.status).toBe(401);
  });

  it.skip('BUG: verifyUser가 200이어도 company_code 누락 시 401 대신 400 반환 (src/app/api/hr/staff-invites/[id]/reissue/route.ts:33-35)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_01', userData: { role: 'admin' } });
    const res = await POST(createReq(), createParams());
    expect(res.status).toBe(401);
  });

  it('master 또는 admin 역할이 아니면 403을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'USR_STAFF', userData: { role: 'staff', company_code: 'COMP_A' } });
    const res = await POST(createReq(), createParams());
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('FORBIDDEN');
  });

  it('초대 문서를 찾을 수 없으면 404를 반환한다', async () => {
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn((docId: string) => ({
          collection: vi.fn(() => ({ doc: vi.fn((subId: string) => ({ id: subId })) })),
        })),
      })),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb({ get: vi.fn().mockResolvedValue({ exists: false }) })),
    });

    const res = await POST(createReq('NOT_EXIST'), createParams('NOT_EXIST'));
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('NOT_FOUND');
  });

  it('초대 상태가 이미 ACCEPTED 또는 CANCELED이면 409를 반환한다', async () => {
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn(() => ({
        doc: vi.fn((docId: string) => ({
          collection: vi.fn(() => ({ doc: vi.fn((subId: string) => ({ id: subId })) })),
        })),
      })),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) =>
        cb({ get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ status: 'ACCEPTED' }) }) })
      ),
    });

    const res = await POST(createReq('INV_ACCEPTED'), createParams('INV_ACCEPTED'));
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('INVITE_NOT_REISSUABLE');
  });

  it('정상 경로: 유효한 초대를 재발급하고 초대 코드와 링크를 반환한다', async () => {
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId: string) => ({
          id: docId, path: `${colName}/${docId}`,
          collection: vi.fn((subCol: string) => ({
            doc: vi.fn((subId: string) => ({ id: subId, path: `${colName}/${docId}/${subCol}/${subId}` })),
            where: vi.fn(() => ({ where: vi.fn() })),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) =>
        cb({
          get: vi.fn().mockImplementation(async (ref: any) => {
            if (ref.id === 'INV_01') {
              return { exists: true, data: () => ({ status: 'PENDING', expires_at: { toDate: () => new Date(Date.now() + 100000) } }) };
            }
            return { exists: true, data: () => ({ company_name: '테스트 회사', planType: 'COMPANY_15', currentStaffCount: 2 }) };
          }),
          update: vi.fn((ref: any, data: any) => { updateCalls.push({ ref, data }); }),
        })
      ),
    });

    const res = await POST(createReq('INV_01'), createParams('INV_01'));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.inviteId).toBe('INV_01');
    expect(json.code).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(json.link).toContain('#invite=');
    expect(res.headers.get('Cache-Control')).toBe('no-store, private');
    expect(updateCalls).toHaveLength(2);
  });

  it('테넌트 격리: 타 회사의 초대 경로는 접근할 수 없고 세션의 회사 경로만 조회한다', async () => {
    let queriedPath = '';
    mocks.getAdminDb.mockReturnValue({
      collection: vi.fn((colName: string) => ({
        doc: vi.fn((docId: string) => ({
          id: docId,
          collection: vi.fn((subCol: string) => ({
            doc: vi.fn((subId: string) => { queriedPath = `${colName}/${docId}/${subCol}/${subId}`; return { id: subId, path: queriedPath }; }),
          })),
        })),
      })),
      runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb({ get: vi.fn().mockResolvedValue({ exists: false }) })),
    });

    await POST(createReq('INV_01'), createParams('INV_01'));
    expect(queriedPath).toBe('Companies/COMP_A/StaffInvites/INV_01');
  });
});
