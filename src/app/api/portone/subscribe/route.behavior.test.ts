import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  fetchWithTimeout: vi.fn(),
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' },
}));

import { POST } from './route';

const makeReq = (body: Record<string, unknown>) =>
  new NextRequest('http://localhost:3000/api/portone/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const setupDb = (
  pendingOverrides: Record<string, unknown> = {},
  companyOverrides: Record<string, unknown> = {},
  userOverrides: Record<string, unknown> = {}
) => {
  const db = createFakeDb({
    'PendingPayments/order_sub_1': {
      company_code: 'COMP_01',
      uid: 'user_master_1',
      planType: 'BASIC',
      amount: 25000,
      status: 'PENDING',
      ...pendingOverrides,
    },
    'Companies/COMP_01': {
      company_code: 'COMP_01',
      planType: 'FREE',
      subscriptionStatus: 'INACTIVE',
      ...companyOverrides,
    },
    'Users/user_master_1': {
      uid: 'user_master_1',
      company_code: 'COMP_01',
      role: 'master',
      ...userOverrides,
    },
  });
  mocks.getAdminDb.mockReturnValue(db);
  return db;
};

describe('POST /api/portone/subscribe — 정기결제 가입 동작 테스트', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_API_SECRET = 'test-portone-secret';

    mocks.verifyUser.mockResolvedValue({
      uid: 'user_master_1',
      userData: { company_code: 'COMP_01', role: 'master' },
      status: 200,
    });

    mocks.fetchWithTimeout.mockImplementation(async (url: string) => {
      if (url.includes('/billing-key')) {
        return {
          ok: true,
          json: async () => ({
            status: 'PAID',
            paidAt: '2026-10-06T00:00:00Z',
            pgTxId: 'pg_tx_sub_123',
          }),
        };
      }
      if (url.includes('/schedule')) {
        return {
          ok: true,
          json: async () => ({ scheduleId: 'sched_sub_next_1' }),
        };
      }
      return { ok: true, json: async () => ({}) };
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

  // 3. 금액: 클라이언트가 보낸 금액이 서버 PendingPayments와 다를 때 거부
  it('3. 금액 위변조: 클라이언트 전달 amount가 서버 PendingPayments.amount와 다르면 400 거부 및 부수효과 0회', async () => {
    const db = setupDb({ amount: 25000 });
    const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 1000 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('결제 금액이 일치하지 않습니다. 위변조가 의심됩니다.');
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(db.writes).toHaveLength(0);
  });

  // 4. 중복: 같은 주문 식별자로 호출 시 멱등 처리
  describe('4. 중복: 멱등성 검증', () => {
    it('이미 SUCCESS 상태인 주문 식별자 호출 시 200 반환 및 PortOne·DB 추가 작업 0회', async () => {
      const db = setupDb({ status: 'SUCCESS' });
      const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 25000 }));
      expect(res.status).toBe(200);
      expect((await res.json()).message).toBe('이미 처리된 결제입니다.');
      expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('정상 완료 후 동일 orderId로 2차 호출 시 재결제 및 재저장 차단', async () => {
      const db = setupDb();
      const res1 = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 25000 }));
      expect(res1.status).toBe(200);
      expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(2); // billingKey 1회 + schedule 1회
      const firstWritesCount = db.writes.length;
      expect(firstWritesCount).toBeGreaterThan(0);

      // 동일 식별자로 2차 호출
      const res2 = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 25000 }));
      expect(res2.status).toBe(200);
      expect((await res2.json()).message).toBe('이미 처리된 결제입니다.');
      // 2차 호출에서 PortOne이나 DB 쓰기가 추가되지 않음
      expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(2);
      expect(db.writes.length).toBe(firstWritesCount);
    });
  });

  // 5. PortOne 호출 실패
  describe('5. PortOne 호출 실패', () => {
    it('PortOne 결제 API 호출 시 네트워크 예외(throw) 발생 시 500 반환, 내부 오류 마스킹 및 DB 쓰기 0회', async () => {
      const db = setupDb();
      mocks.fetchWithTimeout.mockRejectedValueOnce(new Error('Network connection timeout'));

      const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 25000 }));
      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.error).toBe('서버 내부 오류가 발생했습니다.');
      expect(json.error).not.toContain('Network connection timeout');
      expect(db.writes).toHaveLength(0);
    });

    it('PortOne 결제 응답이 HTTP 실패(ok: false)일 경우 400 반환 및 DB 쓰기 0회', async () => {
      const db = setupDb();
      mocks.fetchWithTimeout.mockResolvedValueOnce({
        ok: false,
        json: async () => ({ message: '카드 유효기간 만료' }),
      });

      const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 25000 }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('빌링키 결제 실패: 카드 유효기간 만료');
      expect(db.writes).toHaveLength(0);
    });

    it('PortOne 결제 응답이 HTTP 200이나 승인 실패(status: FAILED)인 경우 400 반환 및 DB 쓰기 0회', async () => {
      const db = setupDb();
      mocks.fetchWithTimeout.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          payment: {
            status: 'FAILED',
            failure: { message: '잔액 부족' },
          },
        }),
      });

      const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 25000 }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain('정기결제 첫 승인 실패: 잔액 부족');
      expect(db.writes).toHaveLength(0);
    });

    it('PortOne 다음 달 스케줄 예약이 실패해도(scheduleResponse.ok = false) 첫 결제 성공 시 DB 트랜잭션은 완수', async () => {
      const db = setupDb();
      mocks.fetchWithTimeout.mockImplementation(async (url: string) => {
        if (url.includes('/billing-key')) {
          return {
            ok: true,
            json: async () => ({ status: 'PAID', paidAt: '2026-10-06T00:00:00Z', pgTxId: 'pg_1' }),
          };
        }
        if (url.includes('/schedule')) {
          return {
            ok: false,
            json: async () => ({ message: '스케줄 슬롯 초과' }),
          };
        }
        return { ok: true, json: async () => ({}) };
      });

      const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 25000 }));
      expect(res.status).toBe(200);
      expect((await res.json()).message).toBe('정기결제 설정 및 결제 성공');
      const company = db.store.get('Companies/COMP_01');
      expect(company?.subscriptionStatus).toBe('ACTIVE');
    });
  });

  // 6. 정상 경로
  describe('6. 정상 경로: 요금제 매핑 및 기대 인자 DB 반영', () => {
    it('BASIC 플랜 정상 구독: COMPANY_5 매핑, PortOne 결제/스케줄 1회, DB 문서(회사, 유저, 결제, 멱등기록) 갱신', async () => {
      const db = setupDb({ planType: 'BASIC', amount: 25000 });
      const res = await POST(makeReq({ billingKey: 'bkey_tok_999', orderId: 'order_sub_1', amount: 25000 }));
      expect(res.status).toBe(200);
      expect((await res.json()).message).toBe('정기결제 설정 및 결제 성공');

      // PortOne 결제 요청 파라미터 검증
      expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(2);
      const [billingKeyCallUrl, billingKeyCallInit] = mocks.fetchWithTimeout.mock.calls[0];
      expect(billingKeyCallUrl).toMatch(/\/payments\/pay_\d+_[a-z0-9]+\/billing-key$/);
      const billingKeyReqBody = JSON.parse(billingKeyCallInit.body);
      expect(billingKeyReqBody.billingKey).toBe('bkey_tok_999');
      expect(billingKeyReqBody.amount).toEqual({ total: 25000 });
      expect(billingKeyReqBody.customer).toEqual({ id: 'user_master_1' });

      // DB 상태 검증
      const company = db.store.get('Companies/COMP_01')!;
      expect(company.planType).toBe('COMPANY_5');
      expect(company.subscriptionStatus).toBe('ACTIVE');
      expect(company.billingCycle).toBe('MONTHLY');
      expect(company.billingKey).toBe('bkey_tok_999');
      expect(company.auto_renew).toBe(true);
      expect(company.next_payment_id).toBeDefined();

      const user = db.store.get('Users/user_master_1')!;
      expect(user.planType).toBe('COMPANY_5');
      expect(user.subscriptionStatus).toBe('ACTIVE');
      expect(user.subscription_status).toBe('active');

      const pending = db.store.get('PendingPayments/order_sub_1')!;
      expect(pending.status).toBe('SUCCESS');

      // payments 컬렉션에 결제 내역 1건 생성 확인
      const paymentEntry = [...db.store.entries()].find(([k]) => k.startsWith('payments/pay_'));
      expect(paymentEntry).toBeDefined();
      expect(paymentEntry![1].amount).toBe(25000);
      expect(paymentEntry![1].status).toBe('success');
      expect(paymentEntry![1].provider).toBe('portone_v2_billing');
      expect(paymentEntry![1].plan_type).toBe('COMPANY_5');
    });

    it('PRO 플랜 정상 구독: COMPANY_10 매핑', async () => {
      const db = setupDb({ planType: 'PRO', amount: 40000 });
      const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 40000 }));
      expect(res.status).toBe(200);
      expect(db.store.get('Companies/COMP_01')?.planType).toBe('COMPANY_10');
    });

    it('PREMIUM 플랜 정상 구독: COMPANY_15 매핑', async () => {
      const db = setupDb({ planType: 'PREMIUM', amount: 80000 });
      const res = await POST(makeReq({ billingKey: 'bkey_1', orderId: 'order_sub_1', amount: 80000 }));
      expect(res.status).toBe(200);
      expect(db.store.get('Companies/COMP_01')?.planType).toBe('COMPANY_15');
    });
  });

  // 7. 권한 검사
  describe('7. 권한 검사: 회사 관리자(master) 아닌 사용자 거부', () => {
    it('로그인 UID가 주문 uid와 다른 경우 403 거부 및 부수효과 0회', async () => {
      const db = setupDb();
      mocks.verifyUser.mockResolvedValueOnce({
        uid: 'user_other_intruder',
        userData: { company_code: 'COMP_01', role: 'master' },
        status: 200,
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
        uid: 'user_master_1',
        userData: { company_code: 'COMP_OTHER', role: 'master' },
        status: 200,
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
        uid: 'user_master_1',
        userData: { company_code: 'COMP_01', role: 'member' },
        status: 200,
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
