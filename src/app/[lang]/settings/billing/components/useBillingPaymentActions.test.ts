import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { chargeTokensV2 } from './v2TokenPurchase'
import { DEFAULT_AI_PRICING_CONFIG } from './billingData'
import { useBillingPaymentActions } from './useBillingPaymentActions'

vi.mock('./v2TokenPurchase', () => ({ chargeTokensV2: vi.fn(async () => {}) }))

const mocks = vi.hoisted(() => ({
  requestPayment: vi.fn(),
  apiFetch: vi.fn(),
  setAiTokenAmount: vi.fn(),
  setIsChargingTokens: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
}))

vi.mock('@/contexts/FeatureFlagContext', () => ({
  useFeatureFlags: () => ({ isAutoPayReady: true }),
}))

vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useRef: <T,>(initial: T) => ({ current: initial }),
  useEffect: vi.fn(),
}))

describe('useBillingPaymentActions - handleChargeTokens', () => {
  const defaultOptions = {
    agreePenalty: true,
    aiPricingConfig: DEFAULT_AI_PRICING_CONFIG,
    apiFetch: mocks.apiFetch,
    appUser: { uid: 'test-uid', user_name: '테스터', email: 'test@example.com' },
    selectedModules: {},
    setAiTokenAmount: mocks.setAiTokenAmount,
    setIsChargingTokens: mocks.setIsChargingTokens,
    subscriptionTotal: { appliedCredits: 0, finalPrice: 0, invalid: false },
    t: (k: string) => k,
  }

  beforeEach(() => {
    vi.clearAllMocks()
    process.env.NEXT_PUBLIC_PORTONE_STORE_ID = 'test-store'
    process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY = 'test-channel'
    ;(globalThis as any).window = {
      PortOne: { requestPayment: mocks.requestPayment },
      location: { origin: 'http://localhost:3000', pathname: '/ko/settings/billing', reload: vi.fn() },
    }
  })

  it('🔴 시험 5: 사전등록 실패(prepareResponse.ok === false) 시 결제창을 열지 않는다', async () => {
    mocks.apiFetch.mockResolvedValue({
      ok: false,
      json: vi.fn().mockResolvedValue({ error: '사전등록 오류 발생' }),
    })

    const { handleChargeTokens } = useBillingPaymentActions(defaultOptions)
    await handleChargeTokens(500)

    expect(mocks.apiFetch).toHaveBeenCalledTimes(1)
    expect(mocks.apiFetch.mock.calls[0][0]).toBe('/api/portone/prepare-token-purchase')
    expect(mocks.requestPayment).toHaveBeenCalledTimes(0)
    expect(toast.error).toHaveBeenCalledWith('사전등록 오류 발생')
    expect(mocks.setIsChargingTokens).toHaveBeenLastCalledWith(false)
  })

  it('🔴 시험 6: 사전등록 성공 시 같은 paymentId로 결제창을 연다', async () => {
    mocks.apiFetch.mockResolvedValue({
      ok: true,
      json: vi.fn().mockResolvedValue({ success: true }),
    })
    mocks.requestPayment.mockResolvedValue({})

    const { handleChargeTokens } = useBillingPaymentActions(defaultOptions)
    await handleChargeTokens(500)

    expect(mocks.apiFetch).toHaveBeenCalledTimes(1)
    const apiPayload = JSON.parse(mocks.apiFetch.mock.calls[0][1].body)
    const expectedPaymentId = apiPayload.paymentId
    expect(typeof expectedPaymentId).toBe('string')
    expect(expectedPaymentId.startsWith('tokens_')).toBe(true)

    expect(mocks.requestPayment).toHaveBeenCalledTimes(1)
    const paymentArg = mocks.requestPayment.mock.calls[0][0]
    expect(paymentArg.paymentId).toBe(expectedPaymentId)
    expect(paymentArg.totalAmount).toBe(apiPayload.amount)
  })

  it('시험 7: 100개 미만 입력 시 100으로 자동 보정하고 결제를 진행하지 않는다', async () => {
    const { handleChargeTokens } = useBillingPaymentActions(defaultOptions)
    await handleChargeTokens(50)

    expect(mocks.setAiTokenAmount).toHaveBeenCalledWith(100)
    expect(toast.error).toHaveBeenCalledWith('낱개 충전은 최소 100개부터 가능합니다. 100개로 자동 보정되었습니다.')
    expect(mocks.apiFetch).not.toHaveBeenCalled()
    expect(mocks.requestPayment).not.toHaveBeenCalled()
    expect(mocks.setIsChargingTokens).not.toHaveBeenCalled()
  })

  it('카드 결제 성공(response.code == null) 직후 /api/portone/verify를 호출한다', async () => {
    const paymentId = 'pay_card_success_1'
    mocks.apiFetch
      .mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({
          paymentId,
          amount: 50000,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: vi.fn().mockResolvedValue({ message: '결제 검증 완료' }),
      })

    mocks.requestPayment.mockResolvedValue({ code: null })

    const options = {
      ...defaultOptions,
      subscriptionTotal: { appliedCredits: 0, finalPrice: 50000, invalid: false },
      selectedModules: { core: true, scm: true },
    }

    const { handleSubscribe } = useBillingPaymentActions(options)
    await handleSubscribe()

    expect(mocks.apiFetch).toHaveBeenCalledTimes(2)
    expect(mocks.apiFetch.mock.calls[0][0]).toBe('/api/portone/prepare-subscription')
    expect(mocks.apiFetch.mock.calls[1][0]).toBe('/api/portone/verify')
    expect(mocks.apiFetch.mock.calls[1][1]).toEqual({
      method: 'POST',
      body: JSON.stringify({ paymentId }),
    })
    expect(toast.success).toHaveBeenCalledWith('크레딧 차감 후 차액 결제가 완료되었습니다!')
  })

  it('미동의 상태(consent.agreed === false)이면 prepare-subscription을 호출하지 않는다', async () => {
    const options = {
      ...defaultOptions,
      agreePenalty: { agreed: false, buyer: { is_business: false } },
      subscriptionTotal: { appliedCredits: 0, finalPrice: 50000, invalid: false },
      selectedModules: { core: true },
    }

    const { handleSubscribe } = useBillingPaymentActions(options)
    await handleSubscribe()

    expect(mocks.apiFetch).not.toHaveBeenCalled()
    expect(toast.error).toHaveBeenCalledWith('환불 정책 및 결제 조건에 동의해 주세요.')
  })

  it('사업자 구매 동의 시 prepare-subscription 본문에 buyer 정보가 포함된다', async () => {
    mocks.apiFetch.mockResolvedValueOnce({
      ok: true,
      json: vi.fn().mockResolvedValue({ paymentId: 'sub_pay_biz_1', amount: 50000 }),
    })
    mocks.requestPayment.mockResolvedValue({ code: 'USER_CANCEL' })

    const options = {
      ...defaultOptions,
      agreePenalty: { agreed: true, buyer: { is_business: true, brn: '1208147521' } },
      subscriptionTotal: { appliedCredits: 0, finalPrice: 50000, invalid: false },
      selectedModules: { core: true },
    }

    const { handleSubscribe } = useBillingPaymentActions(options)
    await handleSubscribe()

    expect(mocks.apiFetch).toHaveBeenCalledTimes(1)
    expect(mocks.apiFetch.mock.calls[0][0]).toBe('/api/portone/prepare-subscription')
    const body = JSON.parse(mocks.apiFetch.mock.calls[0][1].body)
    expect(body.buyer).toEqual({ is_business: true, brn: '1208147521' })
    expect(body.is_business).toBe(true)
    expect(body.brn).toBe('1208147521')
  })

  it('PGR76: serverRights 가 있으면 옛 경로 대신 chargeTokensV2 로 산다', async () => {
    const options = {
      ...defaultOptions,
      serverRights: { subscription: null, modules: {} } as any,
    }
    const { handleChargeTokens } = useBillingPaymentActions(options)
    await handleChargeTokens(300)

    expect(chargeTokensV2).toHaveBeenCalledTimes(1)
    expect((vi.mocked(chargeTokensV2).mock.calls[0][0] as any).quantity).toBe(300)
    expect(mocks.apiFetch).not.toHaveBeenCalled()
    expect(mocks.requestPayment).not.toHaveBeenCalled()
  })
})
