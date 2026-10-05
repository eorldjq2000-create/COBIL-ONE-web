import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn(), fetchWithTimeout: vi.fn(), verifyUser: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' } }));

import { POST } from './route';

const makeReq = (body: Record<string, unknown>) =>
  new NextRequest('http://localhost:3000/api/portone/subscribe', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });

const setupDb = (
  pendingOverrides: Record<string, unknown> = {}, companyOverrides: Record<string, unknown> = {}, userOverrides: Record<string, unknown> = {}
) => {
  const db = createFakeDb({
    'PendingPayments/order_sub_1': { company_code: 'COMP_01', uid: 'user_master_1', planType: 'BASIC', amount: 25000, status: 'PENDING', ...pendingOverrides },
    'Companies/COMP_01': { company_code: 'COMP_01', planType: 'FREE', subscriptionStatus: 'INACTIVE', ...companyOverrides },
    'Users/user_master_1': { uid: 'user_master_1', company_code: 'COMP_01', role: 'master', ...userOverrides },
  });
  mocks.getAdminDb.mockReturnValue(db);
  return db;
};

describe('POST /api/portone/subscribe — 인증·검증·권한 동작 테스트', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_API_SECRET = 'test-portone-secret';
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_master_1', userData: { company_code: 'COMP_01', role: 'master' }, status: 200,
    });
  });

  // 1. 로그인 없음
  it('1. 로그인 없음: verifyUser 실패 시 401 반환 및 PortOne·DB 호출 0회', async () => {
    const db = setupDb();
    mocks.verifyUser.mockResolvedValueOnce({ error: '인증 토큰이 유효하지 않습니다.', status: 401 });
    const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 25000 }));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('인증 토큰이 유효하지 않습니다.');
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(db.writes).toHaveLength(0);
  });

  // 2. 입력 검증 실패
  describe('2. 입력 검증 실패: 4xx 반환 및 부수효과 0회', () => {
    it('필수 필드 누락(billingKey 누락) 시 400 반환', async () => {
      const db = setupDb();
      const res = await POST(makeReq({ orderId: 'order_sub_1', amount: 25000 }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('필수 요청 정보가 누락되었습니다.');
      expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('필수 필드 누락(orderId 누락) 시 400 반환', async () => {
      const db = setupDb();
      const res = await POST(makeReq({ billingKey: 'bkey_1', amount: 25000 }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('필수 요청 정보가 누락되었습니다.');
      expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('필수 필드 누락(amount 누락) 시 400 반환', async () => {
      const db = setupDb();
      const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1' }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('필수 요청 정보가 누락되었습니다.');
      expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('PendingPayments에 없는 orderId 요청 시 404 반환', async () => {
      const db = setupDb();
      const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_nonexistent', amount: 25000 }));
      expect(res.status).toBe(404);
      expect((await res.json()).error).toBe('해당 결제 요청 정보를 찾을 수 없습니다.');
      expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('PendingPayments 데이터의 company_code 누락 시 400 반환', async () => {
      const db = setupDb({ company_code: undefined });
      const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 25000 }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('결제 정보가 올바르지 않습니다.');
      expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('PendingPayments 데이터의 uid 누락 시 400 반환', async () => {
      const db = setupDb({ uid: undefined });
      const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 25000 }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('결제 정보가 올바르지 않습니다.');
      expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });
  });

  // 7. 권한 검사
  describe('7. 권한 검사: 회사 관리자(master) 아닌 사용자 거부', () => {
    it('로그인 UID가 주문 uid와 다른 경우 403 거부 및 부수효과 0회', async () => {
      const db = setupDb();
      mocks.verifyUser.mockResolvedValueOnce({
        uid: 'user_other_intruder', userData: { company_code: 'COMP_01', role: 'master' }, status: 200,
      });
      const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 25000 }));
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe('결제 권한이 일치하지 않습니다.');
      expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('로그인 사용자의 소속 회사가 주문 회사와 다른 경우 403 거부 및 부수효과 0회', async () => {
      const db = setupDb();
      mocks.verifyUser.mockResolvedValueOnce({
        uid: 'user_master_1', userData: { company_code: 'COMP_OTHER', role: 'master' }, status: 200,
      });
      const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 25000 }));
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe('결제 권한이 일치하지 않습니다.');
      expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('사용자 역할이 master가 아닌 경우(role: member) 403 거부 및 부수효과 0회', async () => {
      const db = setupDb();
      mocks.verifyUser.mockResolvedValueOnce({
        uid: 'user_master_1', userData: { company_code: 'COMP_01', role: 'member' }, status: 200,
      });
      const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 25000 }));
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe('결제 권한이 일치하지 않습니다.');
      expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });
  });

  // 서버 환경변수 설정 오류
  it('PORTONE_API_SECRET 누락 시 500 반환 및 부수효과 0회', async () => {
    delete process.env.PORTONE_API_SECRET;
    const db = setupDb();
    const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 25000 }));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('서버 설정 오류');
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(db.writes).toHaveLength(0);
  });
});
