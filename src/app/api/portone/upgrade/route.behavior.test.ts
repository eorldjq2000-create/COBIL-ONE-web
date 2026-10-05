import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';

const EXPECTED_ERROR = '이 업그레이드 경로는 더 이상 사용하지 않습니다. 요금제 화면에서 다시 진행해 주세요.';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  verifyUser: vi.fn(),
  executeImmediateUpgradePayment: vi.fn(),
  revokeOldPortOneSchedules: vi.fn(),
  schedulePortOneNextRenewal: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('./portone-service', () => ({
  executeImmediateUpgradePayment: mocks.executeImmediateUpgradePayment,
  revokeOldPortOneSchedules: mocks.revokeOldPortOneSchedules,
  schedulePortOneNextRenewal: mocks.schedulePortOneNextRenewal,
}));

import { POST, GET } from './route';

const makeReq = (body?: Record<string, unknown>) =>
  new NextRequest('http://localhost:3000/api/portone/upgrade', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });

describe('POST & GET /api/portone/upgrade — UPG-410 폐기 경로 차단 동작 테스트', () => {
  let db: ReturnType<typeof createFakeDb>;

  beforeEach(() => {
    vi.clearAllMocks();
    db = createFakeDb({
      'Companies/COMP_01': { company_code: 'COMP_01', billingKey: 'bkey_1' },
      'Users/user_master_1': { uid: 'user_master_1', role: 'master' },
    });
    mocks.getAdminDb.mockReturnValue(db);
  });

  it('1. 로그인 여부와 무관하게 즉시 410 및 폐기 안내 메시지 반환', async () => {
    mocks.verifyUser.mockResolvedValueOnce({ error: '인증 필요', status: 401 });
    const unauthRes = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
    expect(unauthRes.status).toBe(410);
    expect((await unauthRes.json()).error).toBe(EXPECTED_ERROR);

    mocks.verifyUser.mockResolvedValueOnce({ uid: 'user_master_1', userData: { role: 'master' }, status: 200 });
    const authRes = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
    expect(authRes.status).toBe(410);
    expect((await authRes.json()).error).toBe(EXPECTED_ERROR);
  });

  it('2. 요청 본문 유무/내용과 무관하게 410 반환', async () => {
    const emptyRes = await POST(makeReq());
    expect(emptyRes.status).toBe(410);
    expect((await emptyRes.json()).error).toBe(EXPECTED_ERROR);

    const invalidRes = await POST(makeReq({ invalidField: 'unknown' }));
    expect(invalidRes.status).toBe(410);
    expect((await invalidRes.json()).error).toBe(EXPECTED_ERROR);
  });

  it('3. 외부 결제 및 DB 부수효과 0회: executeImmediateUpgradePayment·스케줄 취소/등록·Firestore 쓰기 호출 0회', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));

    expect(res.status).toBe(410);
    expect((await res.json()).error).toBe(EXPECTED_ERROR);
    expect(mocks.executeImmediateUpgradePayment).not.toHaveBeenCalled();
    expect(mocks.revokeOldPortOneSchedules).not.toHaveBeenCalled();
    expect(mocks.schedulePortOneNextRenewal).not.toHaveBeenCalled();
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
    expect(db.writes).toHaveLength(0);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('4. 동일 요청 2회 병렬 호출 시 둘 다 410 반환 및 결제/부수효과 0회 (이중 과금 결함 방지)', async () => {
    const reqBody = { company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' };
    const [res1, res2] = await Promise.all([POST(makeReq(reqBody)), POST(makeReq(reqBody))]);

    expect(res1.status).toBe(410);
    expect(res2.status).toBe(410);
    expect((await res1.json()).error).toBe(EXPECTED_ERROR);
    expect((await res2.json()).error).toBe(EXPECTED_ERROR);
    expect(mocks.executeImmediateUpgradePayment).not.toHaveBeenCalled();
    expect(db.writes).toHaveLength(0);
  });

  it('5. GET 메서드 호출 시에도 410 반환', async () => {
    const getRes = await GET();
    expect(getRes.status).toBe(410);
    expect((await getRes.json()).error).toBe(EXPECTED_ERROR);
  });
});
