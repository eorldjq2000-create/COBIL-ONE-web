/* eslint-disable react-hooks/rules-of-hooks */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toast } from 'sonner';
import { DEFAULT_AI_PRICING_CONFIG } from './billingData';
import { useBillingPaymentActions } from './useBillingPaymentActions';

const mocks = vi.hoisted(() => ({
  requestPayment: vi.fn(), apiFetch: vi.fn(), setAiTokenAmount: vi.fn(),
  setIsChargingTokens: vi.fn(), v2Fetch: vi.fn(), confirm: vi.fn(), setItem: vi.fn(),
}));

vi.mock('sonner', () => ({ toast: { error: vi.fn(), success: vi.fn(), info: vi.fn() } }));
vi.mock('@/contexts/FeatureFlagContext', () => ({ useFeatureFlags: () => ({ isAutoPayReady: true }) }));
vi.mock('react', async (orig) => ({ ...(await orig<any>()), useRef: <T,>(v: T) => ({ current: v }), useEffect: vi.fn() }));
vi.mock('@/lib/v2/client', () => ({
  v2Fetch: mocks.v2Fetch, resourcePath: (r: string, id: string) => `/api/v2/r/${r}/${id}`,
  V2Error: class V2Error extends Error { constructor(public status: number, public code: string, message?: string) { super(message ?? code); } },
}));
vi.mock('@/lib/kst', async (orig) => ({ ...(await orig<any>()), toKstDateString: () => '2026-11-12' }));

describe('useBillingPaymentActions v2', () => {
  const R_ACTIVE = {
    subscription: { id: 'sub-1', status: 'ACTIVE', startsOn: '2026-11-01', endsOn: '2026-11-30' },
    modules: { core: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' } },
  };
  const defaultOptions = {
    agreePenalty: { agreed: true, buyer: { is_business: false } },
    aiPricingConfig: DEFAULT_AI_PRICING_CONFIG, apiFetch: mocks.apiFetch,
    appUser: { uid: 'test-uid', user_name: '테스터', email: 'test@example.com' },
    selectedModules: {}, setAiTokenAmount: mocks.setAiTokenAmount, setIsChargingTokens: mocks.setIsChargingTokens,
    subscriptionTotal: { appliedCredits: 0, finalPrice: 20000, invalid: false }, serverRights: R_ACTIVE, t: (k: string) => k,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.NEXT_PUBLIC_PORTONE_STORE_ID = 'test-store';
    process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY = 'test-channel';
    mocks.confirm.mockReturnValue(true);
    mocks.requestPayment.mockResolvedValue({});
    mocks.v2Fetch.mockImplementation(async (path: string) => {
      if (path === '/api/v2/r/subscriptions/sub-1') return { id: 'sub-1', plan_version_id: 'pv-1' };
      if (path === '/api/v2/billing/payments/prepare') return { paymentId: 'cbl_1', amountKrw: '8800', orderName: '구독 2026-11-12~2026-11-30' };
      if (path === '/api/v2/billing/payments/verify') return { status: 'PAID' };
      return {};
    });
    (globalThis as any).window = {
      PortOne: { requestPayment: mocks.requestPayment },
      location: { origin: 'http://localhost:3000', pathname: '/ko/settings/billing', reload: vi.fn() },
      confirm: mocks.confirm, sessionStorage: { setItem: mocks.setItem },
    };
  });

  it('H1 일할 추가', async () => {
    const { handleSubscribe } = useBillingPaymentActions({ ...defaultOptions, selectedModules: { core: true, sales: true, scm: true } } as any);
    await handleSubscribe();
    expect(mocks.apiFetch).toHaveBeenCalledTimes(0);
    expect(mocks.v2Fetch.mock.calls.map((c: any) => c[0])).toEqual(['/api/v2/r/subscriptions/sub-1', '/api/v2/billing/payments/prepare', '/api/v2/billing/payments/verify']);
    const prepCall = mocks.v2Fetch.mock.calls[1];
    expect(prepCall[1].method).toBe('POST');
    expect(JSON.parse(prepCall[1].body)).toEqual({ planVersionId: 'pv-1', seats: 1, startsOn: '2026-11-12', endsOn: '2026-11-30', modules: ['core', 'scm', 'sales'], prorate: true });
    expect(mocks.confirm).toHaveBeenCalledTimes(1);
    expect(mocks.requestPayment).toHaveBeenCalledWith(expect.objectContaining({ paymentId: 'cbl_1', totalAmount: 8800, orderName: '구독 2026-11-12~2026-11-30' }));
    expect(JSON.parse(mocks.v2Fetch.mock.calls[2][1].body)).toEqual({ paymentId: 'cbl_1' });
    expect(mocks.setItem).toHaveBeenCalledWith('cobil_module_purchase_result', JSON.stringify({ modules: ['scm'], links: ['L1'] }));
    expect(toast.success).toHaveBeenCalledTimes(1);
  });

  it('H2 정지 뒤 재결제', async () => {
    const { handleSubscribe } = useBillingPaymentActions({
      ...defaultOptions,
      serverRights: { subscription: { id: 'sub-1', status: 'SUSPENDED', startsOn: '2026-10-01', endsOn: '2026-10-31' }, modules: { core: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' } } },
      selectedModules: { core: true, sales: true },
    } as any);
    await handleSubscribe();
    expect(JSON.parse(mocks.v2Fetch.mock.calls[1][1].body)).toEqual({ planVersionId: 'pv-1', seats: 1, startsOn: '2026-11-12', endsOn: '2026-12-11', modules: ['core', 'sales'] });
    expect(mocks.setItem).toHaveBeenCalledWith('cobil_module_purchase_result', JSON.stringify({ modules: [], links: [] }));
  });

  it('H3 기간 중 빼기', async () => {
    const { handleSubscribe } = useBillingPaymentActions({ ...defaultOptions, selectedModules: { core: true, scm: true } } as any);
    await handleSubscribe();
    expect(toast.error).toHaveBeenCalledWith('구독 기간 중에는 모듈·좌석을 줄일 수 없습니다. 만료일 이후 갱신 때 변경해 주세요.');
    expect(mocks.v2Fetch).toHaveBeenCalledTimes(0);
    expect(mocks.requestPayment).toHaveBeenCalledTimes(0);
    expect(mocks.apiFetch).toHaveBeenCalledTimes(0);
  });

  it('H4 추가 없음', async () => {
    const { handleSubscribe } = useBillingPaymentActions({ ...defaultOptions, selectedModules: { core: true, sales: true } } as any);
    await handleSubscribe();
    expect(toast.error).toHaveBeenCalledWith('새로 추가할 모듈을 선택해 주세요.');
    expect(mocks.v2Fetch).toHaveBeenCalledTimes(0);
  });

  it('H5 옛 경로 유지', async () => {
    const stubApi = { ok: false, status: 500, json: async () => ({ error: 'X' }) };
    const cases = [
      { serverRights: undefined, selectedModules: { core: true, sales: true } },
      { couponCode: 'C1', selectedModules: { core: true, sales: true, scm: true } },
      { agreePenalty: { agreed: true, payMethod: 'auto' }, selectedModules: { core: true, sales: true, scm: true } },
      { extraSeats: { scm: 2 }, selectedModules: { core: true, sales: true, scm: true } },
      { selectedModules: { core: true, sales: true, scm: true, addon_bank: true } },
    ];
    for (const c of cases) {
      vi.clearAllMocks(); mocks.apiFetch.mockResolvedValue(stubApi);
      const { handleSubscribe } = useBillingPaymentActions({ ...defaultOptions, ...c } as any);
      await handleSubscribe((c as any).couponCode);
      expect(mocks.apiFetch.mock.calls[0][0]).toBe('/api/portone/prepare-subscription');
      expect(mocks.v2Fetch).toHaveBeenCalledTimes(0);
    }
  });

  it('H6 준비 거부', async () => {
    const { V2Error } = await import('@/lib/v2/client');
    mocks.v2Fetch.mockImplementation(async (path: string) => {
      if (path === '/api/v2/r/subscriptions/sub-1') return { id: 'sub-1', plan_version_id: 'pv-1' };
      if (path === '/api/v2/billing/payments/prepare') throw new V2Error(400, 'QUOTE_UNAVAILABLE', '일할 계산 기간은 현재 구독 기간 안이어야 합니다');
      return {};
    });
    const { handleSubscribe } = useBillingPaymentActions({ ...defaultOptions, selectedModules: { core: true, sales: true, scm: true } } as any);
    await handleSubscribe();
    expect(toast.error).toHaveBeenCalledWith('일할 계산 기간은 현재 구독 기간 안이어야 합니다');
    expect(mocks.requestPayment).toHaveBeenCalledTimes(0);
  });

  it('H7 확정 상태', async () => {
    const testStatus = async (verifyResult: any, isError = false) => {
      vi.clearAllMocks(); mocks.confirm.mockReturnValue(true); mocks.requestPayment.mockResolvedValue({});
      mocks.v2Fetch.mockImplementation(async (p: string) => {
        if (p === '/api/v2/r/subscriptions/sub-1') return { id: 'sub-1', plan_version_id: 'pv-1' };
        if (p === '/api/v2/billing/payments/prepare') return { paymentId: 'cbl_1', amountKrw: '8800', orderName: 'o' };
        if (p === '/api/v2/billing/payments/verify') { if (isError) throw verifyResult; return verifyResult; }
        return {};
      });
      const { handleSubscribe } = useBillingPaymentActions({ ...defaultOptions, selectedModules: { core: true, sales: true, scm: true } } as any);
      await handleSubscribe();
    };
    await testStatus({ status: 'PENDING' });
    expect(toast.info).toHaveBeenCalledWith('결제를 확인하고 있어요. 잠시 후 새로고침해 주세요.');
    expect(mocks.setItem).toHaveBeenCalledTimes(0);
    await testStatus({ status: 'FAILED' });
    expect(toast.error).toHaveBeenCalledWith('결제가 승인되지 않았습니다.');
    expect(mocks.setItem).toHaveBeenCalledTimes(0);
    await testStatus(new Error('net'), true);
    expect(toast.error).toHaveBeenCalledWith('결제 확인에 실패했습니다. 잠시 후 새로고침해 주세요.');
    expect(mocks.setItem).toHaveBeenCalledTimes(0);
  });

  it('H8 확인 취소', async () => {
    mocks.confirm.mockReturnValue(false);
    const { handleSubscribe } = useBillingPaymentActions({ ...defaultOptions, selectedModules: { core: true, sales: true, scm: true } } as any);
    await handleSubscribe();
    expect(mocks.requestPayment).toHaveBeenCalledTimes(0);
    expect(mocks.confirm.mock.calls[0][0]).toContain('8,800');
  });

  it('H9 카드 실패', async () => {
    mocks.requestPayment.mockResolvedValue({ code: 'FAILURE_TYPE_PG', message: '한도 초과' });
    const { handleSubscribe } = useBillingPaymentActions({ ...defaultOptions, selectedModules: { core: true, sales: true, scm: true } } as any);
    await handleSubscribe();
    expect(toast.error).toHaveBeenCalledWith('결제 실패: 한도 초과');
    expect(mocks.v2Fetch).toHaveBeenCalledTimes(2);
  });

  it('H10 rights 에 planVersionId 가 있으면 구독 행을 조회하지 않는다', async () => {
    const { handleSubscribe } = useBillingPaymentActions({
      ...defaultOptions,
      serverRights: { ...R_ACTIVE, subscription: { ...R_ACTIVE.subscription, planVersionId: 'pv-9' } },
      selectedModules: { core: true, sales: true, scm: true },
    } as any);
    await handleSubscribe();
    expect(mocks.v2Fetch.mock.calls.map((c: any) => c[0])).toEqual(['/api/v2/billing/payments/prepare', '/api/v2/billing/payments/verify']);
    const prepCall = mocks.v2Fetch.mock.calls[0];
    expect(JSON.parse(prepCall[1].body).planVersionId).toBe('pv-9');
  });

  it('H11 확인 취소 뒤 재시도는 새 멱등 키', async () => {
    const { handleSubscribe } = useBillingPaymentActions({ ...defaultOptions, selectedModules: { core: true, sales: true, scm: true } } as any);
    mocks.confirm.mockReturnValueOnce(false);
    await handleSubscribe();
    await handleSubscribe();
    const calls = mocks.v2Fetch.mock.calls.filter((c: any) => c[0] === '/api/v2/billing/payments/prepare');
    expect(calls).toHaveLength(2);
    expect(calls[0][1].headers['Idempotency-Key']).not.toBe(calls[1][1].headers['Idempotency-Key']);
  });
});
