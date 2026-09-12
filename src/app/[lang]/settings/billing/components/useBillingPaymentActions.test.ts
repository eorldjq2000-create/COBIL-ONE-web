import { beforeEach, describe, expect, it, vi } from 'vitest'
import { toast } from 'sonner'
import { DEFAULT_AI_PRICING_CONFIG } from './billingData'
import { useBillingPaymentActions } from './useBillingPaymentActions'

const mocks = vi.hoisted(() => ({
  requestPayment: vi.fn(),
  apiFetch: vi.fn(),
  setAiTokenAmount: vi.fn(),
  setIsChargingTokens: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: { error: vi.fn(), success: vi.fn() },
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
})
