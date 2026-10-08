import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
  acceptStaffInvite: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/services/hr/acceptStaffInvite', () => ({
  acceptStaffInvite: mocks.acceptStaffInvite,
  StaffInviteError: class extends Error {},
}));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'ts'), increment: vi.fn((n: number) => ({ _n: n })) },
}));

import { POST } from './route';

describe('POST /api/auth/register-staff - actor branch_uid 4대보험 이벤트 테스트', () => {
  let createdEvents: Record<string, any> = {};
  let createShouldThrow = false;

  beforeEach(() => {
    vi.clearAllMocks();
    createdEvents = {};
    createShouldThrow = false;
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid: 'staff-uid-1', email: 'staff@cobil.kr' });
  });

  function setupDb() {
    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn(async (ref: any) => {
          const id = ref?.id;
          if (id === 'COMP-A') return { exists: true, data: () => ({ company_name: 'A', planType: 'CO', is_blocked: false, branch_isolation: true, currentStaffCount: 2 }) };
          if (id === 'BR-GANGNAM') return { exists: true, data: () => ({ company_code: 'COMP-A', branch_name: '강남점', branch_uid: 'B1' }) };
          if (id === 'B1') return { exists: true, data: () => ({ name: '강남점', status: 'ACTIVE', is_hq: false }) };
          return { exists: false, docs: [], empty: true };
        }),
        set: vi.fn(),
        update: vi.fn(),
      };
      return await cb(transaction);
    });

    const docMock = (id: string, col: string): any => ({
      id,
      collection: (sub: string) => colMock(sub),
      create: vi.fn(async (data: any) => {
        if (createShouldThrow) throw new Error('DB_ERR');
        if (col === 'InsuranceEvents') createdEvents[id] = data;
      }),
    });

    const colMock = (cName: string): any => ({
      doc: vi.fn((id: string) => docMock(id, cName)),
      where: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ docs: [], empty: true }),
    });

    mocks.getAdminDb.mockReturnValue({ collection: vi.fn((c: string) => colMock(c)), runTransaction });
  }

  const makeReq = (body: any) => new NextRequest('http://localhost:3000/api/auth/register-staff', {
    method: 'POST',
    headers: { Authorization: 'Bearer token' },
    body: JSON.stringify({ agreeTerms: true, agreePrivacy: true, ...body }),
  });

  it('지점 코드 가입(joinBranch.branch_uid=B1, 강남점) → 이벤트 쓰기 branch_uid === B1 (강남점 아님)', async () => {
    setupDb();
    mocks.acceptStaffInvite.mockResolvedValue({
      inviteId: 'inv-1', user_name: '강남직원', rank: '사원', join_date: '2026-03-01', branch: '강남점',
    });

    const res = await POST(makeReq({ company_code: 'BR-GANGNAM', userName: '강남직원', invite_code: 'INV1' }));
    expect(res.status).toBe(200);

    const event = Object.values(createdEvents)[0];
    expect(event).toBeDefined();
    expect(event.branch_uid).toBe('B1');
    expect(event.branch_uid).not.toBe('강남점');
  });

  it('회사 코드 가입(branch_uid null) → 이벤트 쓰기 branch_uid === HQ', async () => {
    setupDb();
    mocks.acceptStaffInvite.mockResolvedValue({
      inviteId: 'inv-2', user_name: '본사직원', rank: '사원', join_date: '2026-03-01', branch: null,
    });

    const res = await POST(makeReq({ company_code: 'COMP-A', userName: '본사직원', invite_code: 'INV2' }));
    expect(res.status).toBe(200);

    const event = Object.values(createdEvents)[0];
    expect(event).toBeDefined();
    expect(event.branch_uid).toBe('HQ');
  });

  it('이벤트 헬퍼가 throw 해도 가입 응답 동일(200)', async () => {
    setupDb();
    createShouldThrow = true;
    mocks.acceptStaffInvite.mockResolvedValue({
      inviteId: 'inv-3', user_name: '오류직원', rank: '사원', join_date: '2026-03-01', branch: '강남점',
    });

    const res = await POST(makeReq({ company_code: 'BR-GANGNAM', userName: '오류직원', invite_code: 'INV3' }));
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.success).toBe(true);
  });
});
