import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { useAutoPayCheckout } from './useAutoPayCheckout';
import { BILLING_CONSENT_VERSION } from '@/lib/legal/policyVersions';
import { toast } from 'sonner';

let mockIsAutoPayReady = true;
vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => ({ isAutoPayReady: mockIsAutoPayReady }),
}));

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useEffect: (cb: any) => cb(),
}));

vi.mock('sonner', () => ({
  toast: {
    error: vi.fn(),
    success: vi.fn(),
    info: vi.fn(),
  },
}));

describe('useAutoPayCheckout', () => {
  let mockSessionStorage: Record<string, string> = {};

  beforeEach(() => {
    vi.clearAllMocks();
    mockSessionStorage = {};
    mockIsAutoPayReady = true;

    global.sessionStorage = {
      getItem: vi.fn((key: string) => mockSessionStorage[key] || null),
      setItem: vi.fn((key: string, val: string) => { mockSessionStorage[key] = val; }),
      removeItem: vi.fn((key: string) => { delete mockSessionStorage[key]; }),
      clear: vi.fn(() => { mockSessionStorage = {}; }),
      length: 0,
      key: vi.fn(() => null),
    };

    process.env.NEXT_PUBLIC_PORTONE_STORE_ID = 'store_test_123';
    process.env.NEXT_PUBLIC_PORTONE_BILLING_CHANNEL_KEY = 'ch_billing_test_456';
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('플래그 꺼짐 -> 발급 호출 0', async () => {
    mockIsAutoPayReady = false;
    const issueBillingKey = vi.fn();
    (global as any).window = { PortOne: { requestIssueBillingKey: issueBillingKey } };

    const { run } = useAutoPayCheckout();
    await run('pay_123', { customerId: 'user_1' });

    expect(issueBillingKey).not.toHaveBeenCalled();
  });

  it('미동의 -> 발급 0', async () => {
    const issueBillingKey = vi.fn();
    (global as any).window = { PortOne: { requestIssueBillingKey: issueBillingKey } };

    const { run } = useAutoPayCheckout({
      consent: { agreed: false, buyer: { is_business: false }, payMethod: 'auto', autoAgreed: false },
    });
    await run('pay_123', { customerId: 'user_1' });

    expect(issueBillingKey).not.toHaveBeenCalled();
  });

  it('발급 응답 code -> activate 0, sessionStorage 삭제', async () => {
    const issueBillingKey = vi.fn().mockResolvedValue({ code: 'INVALID_CARD', message: '카드 한도 초과' });
    (global as any).window = { PortOne: { requestIssueBillingKey: issueBillingKey } };
    const apiFetch = vi.fn();

    const { run } = useAutoPayCheckout({ apiFetch });
    await run('pay_123', { customerId: 'user_1' });

    expect(issueBillingKey).toHaveBeenCalledTimes(1);
    expect(apiFetch).not.toHaveBeenCalled();
    expect(sessionStorage.removeItem).toHaveBeenCalledWith('cobil_autopay_pending');
    expect(toast.error).toHaveBeenCalledWith('카드 한도 초과');
  });

  it('성공 -> activate 1회, body.paymentId 가 prepare ID 그대로 및 consent.version 일치', async () => {
    const issueBillingKey = vi.fn().mockResolvedValue({ billingKey: 'bkey_xyz_789' });
    (global as any).window = { PortOne: { requestIssueBillingKey: issueBillingKey } };
    const apiFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, auto_pay_registered: true }),
    });

    const { run } = useAutoPayCheckout({ apiFetch });
    await run('pay_prepared_999', { customerId: 'user_1', fullName: '홍길동', email: 'test@cobil.io' });

    expect(issueBillingKey).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith('/api/portone/billing-key/activate', expect.objectContaining({
      method: 'POST',
      body: JSON.stringify({
        paymentId: 'pay_prepared_999',
        billingKey: 'bkey_xyz_789',
        consent: { version: BILLING_CONSENT_VERSION },
      }),
    }));
    expect(sessionStorage.removeItem).toHaveBeenCalledWith('cobil_autopay_pending');
    expect(toast.success).toHaveBeenCalled();
  });

  it('auto_pay_registered false -> 안내 토스트', async () => {
    const issueBillingKey = vi.fn().mockResolvedValue({ billingKey: 'bkey_xyz_789' });
    (global as any).window = { PortOne: { requestIssueBillingKey: issueBillingKey } };
    const apiFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, auto_pay_registered: false }),
    });

    const { run } = useAutoPayCheckout({ apiFetch });
    await run('pay_555', { customerId: 'user_1' });

    expect(toast.error).toHaveBeenCalledWith(
      expect.stringContaining('결제는 완료됐지만 자동결제 등록이 안 됐습니다')
    );
  });

  it('resumeFromRedirect: 쿼리 billingKey + 저장 pending -> activate 1회, 저장 없음 -> 0', async () => {
    const apiFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, auto_pay_registered: true }),
    });
    (global as any).window = { location: { search: '' } };

    const { resumeFromRedirect } = useAutoPayCheckout({ apiFetch });

    // 1) 저장 없음 -> 0
    await resumeFromRedirect(new URLSearchParams('?billingKey=bkey_redirect_111'));
    expect(apiFetch).not.toHaveBeenCalled();

    // 2) 저장 pending 있음 -> activate 1회
    mockSessionStorage['cobil_autopay_pending'] = JSON.stringify({
      paymentId: 'pay_redirect_222',
      version: BILLING_CONSENT_VERSION,
    });

    await resumeFromRedirect(new URLSearchParams('?billingKey=bkey_redirect_111'));
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith('/api/portone/billing-key/activate', expect.objectContaining({
      body: JSON.stringify({
        paymentId: 'pay_redirect_222',
        billingKey: 'bkey_redirect_111',
        consent: { version: BILLING_CONSENT_VERSION },
      }),
    }));
    expect(sessionStorage.removeItem).toHaveBeenCalledWith('cobil_autopay_pending');
  });
});
