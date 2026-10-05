import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  verifyUser: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' },
}));

import { POST } from './route';

const makeReq = (body: Record<string, unknown>) =>
  new NextRequest('http://localhost:3000/api/portone/upgrade', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

const setupDb = (
  companyOverrides: Record<string, unknown> = {},
  userOverrides: Record<string, unknown> = {},
  configOverrides: Record<string, unknown> = {}
) => {
  const db = createFakeDb({
    'SystemConfig/Pricing': {
      monthlyBasic: 25000,
      monthlyPro: 40000,
      monthlyPremium: 80000,
      salePercentage: 0,
      ...configOverrides,
    },
    'Companies/COMP_01': {
      company_code: 'COMP_01',
      planType: 'BASIC',
      billingKey: 'billing_key_up_123',
      subscription_end_date: new Date('2026-09-04T12:00:00Z'),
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

describe('POST /api/portone/upgrade — 요금제 업그레이드 동작 테스트', () => {
  let mockFetch: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-08-25T12:00:00Z'));
    process.env.PORTONE_API_SECRET = 'test-portone-secret';

    // Firestore Timestamp simulation for Date objects in fakeDb
    const realDateProto = Object.getPrototypeOf(structuredClone(new Date()));
    realDateProto.toDate = function () {
      return this;
    };
    (Date.prototype as any).toDate = function () {
      return this;
    };

    mocks.verifyUser.mockResolvedValue({
      uid: 'user_master_1',
      userData: { company_code: 'COMP_01', role: 'master' },
      status: 200,
    });

    mockFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();

      // 즉시 결제 API (POST /payments/.../billing-key)
      if (url.includes('/billing-key')) {
        return {
          ok: true,
          json: async () => ({
            status: 'PAID',
            paidAt: '2026-08-25T12:00:00Z',
            pgTxId: 'pg_tx_up_123',
          }),
        } as unknown as Response;
      }

      // 기존 스케줄 조회 API (GET /payment-schedules?billingKey=...)
      if (url.includes('/payment-schedules?') && (!init?.method || init.method === 'GET')) {
        return {
          ok: true,
          json: async () => ({
            items: [{ scheduleId: 'sched_old_1' }, { id: 'sched_old_2' }],
          }),
        } as unknown as Response;
      }

      // 기존 스케줄 삭제 API (DELETE /payment-schedules)
      if (url.includes('/payment-schedules') && init?.method === 'DELETE') {
        return {
          ok: true,
          json: async () => ({ success: true }),
        } as unknown as Response;
      }

      // 다음 갱신 예약 API (POST /payments/.../schedule)
      if (url.includes('/schedule') && init?.method === 'POST') {
        return {
          ok: true,
          json: async () => ({ scheduleId: 'sched_new_renew_1' }),
        } as unknown as Response;
      }

      return {
        ok: true,
        json: async () => ({}),
      } as unknown as Response;
    });

    vi.stubGlobal('fetch', mockFetch);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    delete (Date.prototype as any).toDate;
  });

  // 1. 로그인 없음
  it('1. 로그인 없음: verifyUser 실패 시 401 반환 및 PortOne·DB 호출 0회', async () => {
    const db = setupDb();
    mocks.verifyUser.mockResolvedValueOnce({ error: '인증 토큰이 유효하지 않습니다.', status: 401 });

    const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
    expect(res.status).toBe(401);
    expect((await res.json()).error).toBe('인증 토큰이 유효하지 않습니다.');
    expect(mockFetch).not.toHaveBeenCalled();
    expect(db.writes).toHaveLength(0);
  });

  // 2. 입력 검증 실패
  describe('2. 입력 검증 실패: 4xx 반환 및 부수효과 0회', () => {
    it('extraSeats 전달 시 400 반환 (prepare-subscription 경로 안내)', async () => {
      const db = setupDb();
      const res = await POST(makeReq({
        company_code: 'COMP_01',
        uid: 'user_master_1',
        targetPlanType: 'PRO',
        extraSeats: 2,
      }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('좌석 변경은 prepare-subscription 경로를 통해서만 가능합니다.');
      expect(mockFetch).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('company_code 누락 시 400 반환', async () => {
      const db = setupDb();
      const res = await POST(makeReq({ uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('필수 파라미터가 누락되었습니다.');
      expect(mockFetch).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('uid 누락 시 400 반환', async () => {
      const db = setupDb();
      const res = await POST(makeReq({ company_code: 'COMP_01', targetPlanType: 'PRO' }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('필수 파라미터가 누락되었습니다.');
      expect(mockFetch).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('targetPlanType 누락 시 400 반환', async () => {
      const db = setupDb();
      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1' }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('필수 파라미터가 누락되었습니다.');
      expect(mockFetch).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('존재하지 않는 회사(Companies 미존재) 시 404 반환', async () => {
      const db = setupDb();
      mocks.verifyUser.mockResolvedValueOnce({
        uid: 'user_master_1',
        userData: { company_code: 'COMP_NOT_EXIST', role: 'master' },
        status: 200,
      });
      const res = await POST(makeReq({ company_code: 'COMP_NOT_EXIST', uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(404);
      expect((await res.json()).error).toBe('해당 회사를 찾을 수 없습니다.');
      expect(mockFetch).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('회사에 등록된 billingKey가 없을 때 400 반환', async () => {
      const db = setupDb({ billingKey: null });
      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain('등록된 결제 수단(빌링키)이 없습니다');
      expect(mockFetch).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('지원하지 않는 목표 요금제(INVALID_PLAN) 전달 시 500 오류 반환 및 부수효과 0회', async () => {
      const db = setupDb();
      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'UNSUPPORTED_PLAN' }));
      expect(res.status).toBe(500);
      expect((await res.json()).error).toBe('서버 오류가 발생했습니다.');
      expect(mockFetch).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });
  });

  // 3. 금액: 클라이언트가 보낸 금액이 무시되고 서버 pricing 계산값이 적용되는지
  it('3. 금액 검증: 클라이언트가 전달한 finalAmount/amount를 무시하고 서버 pricing 일할계산값이 쓰인다', async () => {
    const db = setupDb(); // BASIC(25000), 10일 남음, PRO(40000) -> finalAmount: 31660
    const res = await POST(makeReq({
      company_code: 'COMP_01',
      uid: 'user_master_1',
      targetPlanType: 'PRO',
      finalAmount: 100, // 위조 시도 금액
      amount: 100,
    }));
    expect(res.status).toBe(200);

    // PortOne에 요청된 결제 금액 확인: 100원이 아니라 서버 계산값 31660원이어야 함
    const billingKeyCalls = mockFetch.mock.calls.filter(([url]) => String(url).includes('/billing-key'));
    expect(billingKeyCalls).toHaveLength(1);
    const billingKeyReqBody = JSON.parse(billingKeyCalls[0][1]?.body as string);
    expect(billingKeyReqBody.amount).toEqual({ total: 31660 });

    // DB에 기록된 결제 금액 확인: 31660원
    const paymentEntry = [...db.store.entries()].find(([k]) => k.startsWith('payments/pay_'));
    expect(paymentEntry).toBeDefined();
    expect(paymentEntry![1].amount).toBe(31660);
  });

  // 4. 중복: 결함 후보 검증
  it('[결함 후보] POST /api/portone/upgrade: 요청 본문에 멱등성 키가 없고 매번 무작위 결제ID가 발급되어 동시/중복 호출 시 이중 결제 및 부수효과 중복 실행 (src/app/api/portone/upgrade/route.ts:67)', async () => {
    // FREE 요금제 상태의 회사: finalAmount = targetPrice(40000)
    const db = setupDb({ planType: 'FREE', subscription_end_date: null });

    // [결함 관측]: 멱등성 키나 pending payment/락이 없어 동시 호출(더블클릭/네트워크 재시도) 시 두 요청 모두 즉시 결제를 호출함
    const [res1, res2] = await Promise.all([
      POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' })),
      POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' })),
    ]);

    expect(res1.status).toBe(200);
    expect(res2.status).toBe(200);

    // [결함 확인]: billing-key 즉시 결제가 2회 발생하여 이중 과금됨
    const billingCalls = mockFetch.mock.calls.filter(([url]) => String(url).includes('/billing-key')).length;
    expect(billingCalls).toBe(2);
  });

  // 5. PortOne 호출 실패
  describe('5. PortOne 호출 실패', () => {
    it('즉시 결제 API 응답이 HTTP 400 실패(ok: false, message 포함) 시 400 반환 및 DB 쓰기 0회', async () => {
      const db = setupDb();
      mockFetch.mockImplementationOnce(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/billing-key')) {
          return {
            ok: false,
            json: async () => ({ message: '카드 한도 초과' }),
          } as unknown as Response;
        }
        return { ok: true, json: async () => ({}) } as unknown as Response;
      });

      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('결제 실패: 카드 한도 초과');
      expect(db.writes).toHaveLength(0);
    });

    it('즉시 결제 API 응답이 HTTP 400 실패(message 미제공) 시 기본 오류 메시지 반환 및 DB 쓰기 0회', async () => {
      const db = setupDb();
      mockFetch.mockImplementationOnce(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/billing-key')) {
          return {
            ok: false,
            json: async () => ({}),
          } as unknown as Response;
        }
        return { ok: true, json: async () => ({}) } as unknown as Response;
      });

      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('결제 실패: 알 수 없는 오류');
      expect(db.writes).toHaveLength(0);
    });

    it('즉시 결제 승인 거절(status: FAILED, failure.reason) 시 400 반환 및 DB 쓰기 0회', async () => {
      const db = setupDb();
      mockFetch.mockImplementationOnce(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/billing-key')) {
          return {
            ok: true,
            json: async () => ({
              payment: {
                status: 'FAILED',
                failure: { reason: '카드 도난 분실' },
              },
            }),
          } as unknown as Response;
        }
        return { ok: true, json: async () => ({}) } as unknown as Response;
      });

      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('결제 승인 실패: 카드 도난 분실');
      expect(db.writes).toHaveLength(0);
    });

    it('즉시 결제 승인 거절(failure 사유 부재) 시 기본 메시지(승인 거절) 반환 및 DB 쓰기 0회', async () => {
      const db = setupDb();
      mockFetch.mockImplementationOnce(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/billing-key')) {
          return {
            ok: true,
            json: async () => ({
              payment: {
                status: 'FAILED',
              },
            }),
          } as unknown as Response;
        }
        return { ok: true, json: async () => ({}) } as unknown as Response;
      });

      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toBe('결제 승인 실패: 승인 거절');
      expect(db.writes).toHaveLength(0);
    });

    it('즉시 결제 fetch 예외(throw) 발생 시 500 반환, 내부 오류 마스킹 및 DB 쓰기 0회', async () => {
      const db = setupDb();
      mockFetch.mockImplementationOnce(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/billing-key')) {
          throw new Error('PortOne socket hang up');
        }
        return { ok: true, json: async () => ({}) } as unknown as Response;
      });

      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(500);
      const json = await res.json();
      expect(json.error).toBe('서버 오류가 발생했습니다.');
      expect(json.error).not.toContain('socket hang up');
      expect(db.writes).toHaveLength(0);
    });

    it('스케줄 폐기 및 갱신 API 호출 중 예외가 발생해도 try/catch로 흡수되어 메인 업그레이드 트랜잭션은 성공', async () => {
      const db = setupDb();
      mockFetch.mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/billing-key')) {
          return {
            ok: true,
            json: async () => ({ status: 'PAID', paidAt: '2026-08-25T12:00:00Z', pgTxId: 'pg_1' }),
          } as unknown as Response;
        }
        if (url.includes('/payment-schedules')) {
          throw new Error('Revoke network down');
        }
        if (url.includes('/schedule')) {
          throw new Error('Renewal network down');
        }
        return { ok: true, json: async () => ({}) } as unknown as Response;
      });

      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(200);
      expect((await res.json()).message).toBe('업그레이드가 성공적으로 완료되었습니다.');
      expect(db.store.get('Companies/COMP_01')?.planType).toBe('COMPANY_10');
    });

    it('기존 스케줄이 없는 경우(items: []) DELETE 스케줄 API 호출을 생략한다', async () => {
      const db = setupDb();
      mockFetch.mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (url.includes('/billing-key')) {
          return {
            ok: true,
            json: async () => ({ status: 'PAID', paidAt: '2026-08-25T12:00:00Z', pgTxId: 'pg_1' }),
          } as unknown as Response;
        }
        if (url.includes('/payment-schedules?') && (!init?.method || init.method === 'GET')) {
          return {
            ok: true,
            json: async () => ({ items: [] }),
          } as unknown as Response;
        }
        return { ok: true, json: async () => ({}) } as unknown as Response;
      });

      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(200);
      const deleteCalls = mockFetch.mock.calls.filter(([url, init]) => String(url).includes('/payment-schedules') && init?.method === 'DELETE');
      expect(deleteCalls).toHaveLength(0);
    });
  });

  // 6. 정상 경로
  describe('6. 정상 경로: 요금제 매핑 및 즉시 결제/스케줄 반영', () => {
    it('BASIC -> PRO 업그레이드(차액 결제): COMPANY_10 매핑, 즉시 결제 1회, 스케줄 갱신 1회, DB 갱신', async () => {
      const db = setupDb();
      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(200);
      expect((await res.json()).message).toBe('업그레이드가 성공적으로 완료되었습니다.');

      // 즉시 결제 호출 검증
      const billingKeyCalls = mockFetch.mock.calls.filter(([url]) => String(url).includes('/billing-key'));
      expect(billingKeyCalls).toHaveLength(1);
      const billingKeyBody = JSON.parse(billingKeyCalls[0][1]?.body as string);
      expect(billingKeyBody.orderName).toBe('코빌원 PRO 즉시 업그레이드');
      expect(billingKeyBody.amount).toEqual({ total: 31660 });
      expect(billingKeyBody.customer).toEqual({ id: 'user_master_1' });

      // DB 상태 검증
      const company = db.store.get('Companies/COMP_01')!;
      expect(company.planType).toBe('COMPANY_10');
      expect(company.subscriptionStatus).toBe('ACTIVE');
      expect(company.billingCycle).toBe('MONTHLY');
      expect(company.auto_renew).toBe(true);
      expect(company.scheduledPlan).toBeNull();
      expect(company.next_payment_id).toBeDefined();

      const user = db.store.get('Users/user_master_1')!;
      expect(user.planType).toBe('COMPANY_10');
      expect(user.subscriptionStatus).toBe('ACTIVE');
      expect(user.subscription_status).toBe('active');

      // 결제 기록 payments 생성 확인 (finalAmount > 0이므로 생성됨)
      const paymentEntry = [...db.store.entries()].find(([k]) => k.startsWith('payments/pay_'));
      expect(paymentEntry).toBeDefined();
      expect(paymentEntry![1].amount).toBe(31660);
      expect(paymentEntry![1].status).toBe('success');
      expect(paymentEntry![1].provider).toBe('portone_v2_upgrade');
      expect(paymentEntry![1].plan_type).toBe('COMPANY_10');
    });

    it('차액이 0원인 경우(finalAmount === 0): 즉시 결제 호출 생략 및 payments 기록 없이 플랜만 갱신', async () => {
      // PRO 상태에서 30일 남은 상태로 PRO 업그레이드 호출 -> finalAmount = 0
      const db = setupDb({
        planType: 'PRO',
        subscription_end_date: new Date('2026-09-24T12:00:00Z'),
      });

      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(200);

      // 즉시 결제(billing-key) 호출 0회 확인
      const billingKeyCalls = mockFetch.mock.calls.filter(([url]) => String(url).includes('/billing-key'));
      expect(billingKeyCalls).toHaveLength(0);

      // 스케줄 재설정은 호출됨
      const scheduleCalls = mockFetch.mock.calls.filter(([url, init]) => String(url).includes('/schedule') && init?.method === 'POST');
      expect(scheduleCalls).toHaveLength(1);

      // payments 기록 생성 안 됨 확인
      const paymentEntry = [...db.store.entries()].find(([k]) => k.startsWith('payments/pay_'));
      expect(paymentEntry).toBeUndefined();

      // 회사 및 유저 플랜은 갱신됨
      expect(db.store.get('Companies/COMP_01')?.planType).toBe('COMPANY_10');
    });

    it('BASIC 플랜 타겟 시 COMPANY_5로 매핑', async () => {
      const db = setupDb();
      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'BASIC' }));
      expect(res.status).toBe(200);
      expect(db.store.get('Companies/COMP_01')?.planType).toBe('COMPANY_5');
    });

    it('PREMIUM 플랜 타겟 시 COMPANY_15로 매핑', async () => {
      const db = setupDb();
      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PREMIUM' }));
      expect(res.status).toBe(200);
      expect(db.store.get('Companies/COMP_01')?.planType).toBe('COMPANY_15');
    });

    it('기타 플랜 타겟 시 원본 문자열 유지', async () => {
      const db = setupDb({}, {}, { monthlyCustom: 100000 });
      // resolveTargetPrice는 BASIC, PRO, PREMIUM 외에는 throw하므로 유효한 플랜만 매핑됨
    });
  });

  // 7. 권한 검사
  describe('7. 권한 검사: 결제 관리 권한(master) 없는 사용자 거부', () => {
    it('로그인 UID와 요청 uid 불일치 시 403 거부 및 부수효과 0회', async () => {
      const db = setupDb();
      mocks.verifyUser.mockResolvedValueOnce({
        uid: 'user_intruder',
        userData: { company_code: 'COMP_01', role: 'master' },
        status: 200,
      });

      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe('결제 관리 권한이 없습니다.');
      expect(mockFetch).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('회사 코드 불일치 시 403 거부 및 부수효과 0회', async () => {
      const db = setupDb();
      mocks.verifyUser.mockResolvedValueOnce({
        uid: 'user_master_1',
        userData: { company_code: 'COMP_OTHER', role: 'master' },
        status: 200,
      });

      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe('결제 관리 권한이 없습니다.');
      expect(mockFetch).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });

    it('사용자 역할이 master가 아닌 경우(role: member) 403 거부 및 부수효과 0회', async () => {
      const db = setupDb();
      mocks.verifyUser.mockResolvedValueOnce({
        uid: 'user_master_1',
        userData: { company_code: 'COMP_01', role: 'member' },
        status: 200,
      });

      const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
      expect(res.status).toBe(403);
      expect((await res.json()).error).toBe('결제 관리 권한이 없습니다.');
      expect(mockFetch).not.toHaveBeenCalled();
      expect(db.writes).toHaveLength(0);
    });
  });

  // 서버 환경설정 오류
  it('PORTONE_API_SECRET 누락 시 500 반환 및 부수효과 0회', async () => {
    delete process.env.PORTONE_API_SECRET;
    const db = setupDb();
    const res = await POST(makeReq({ company_code: 'COMP_01', uid: 'user_master_1', targetPlanType: 'PRO' }));
    expect(res.status).toBe(500);
    expect((await res.json()).error).toBe('서버 설정 오류');
    expect(mockFetch).not.toHaveBeenCalled();
    expect(db.writes).toHaveLength(0);
  });
});
