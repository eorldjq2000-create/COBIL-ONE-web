import { toast } from 'sonner'
import { AiPricingConfig, calculateAiTokenPrice } from './billingData'

declare global {
  interface Window {
    PortOne?: {
      requestPayment: (request: Record<string, unknown>) => Promise<{ code?: string; message?: string }>
    }
  }
}

interface UseBillingPaymentActionsOptions {
  agreePenalty: boolean
  aiPricingConfig: AiPricingConfig
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>
  appUser: any
  selectedModules: Record<string, boolean>
  setAiTokenAmount: (amount: number) => void
  setIsChargingTokens: (isCharging: boolean) => void
  subscriptionTotal: { appliedCredits: number; finalPrice: number; invalid: boolean; invalidReason?: string }
  t: (key: string) => string
}

export function useBillingPaymentActions({
  agreePenalty,
  aiPricingConfig,
  apiFetch,
  appUser,
  selectedModules,
  setAiTokenAmount,
  setIsChargingTokens,
  subscriptionTotal,
  t,
}: UseBillingPaymentActionsOptions) {
  const requestCardPayment = async (paymentId: string, orderName: string, totalAmount: number) => {
    if (!window.PortOne) {
      toast.error(t('결제 모듈을 불러올 수 없습니다. 화면을 새로고침해 주세요.'))
      return null
    }
    return window.PortOne.requestPayment({
      storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID,
      channelKey: process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY,
      paymentId, orderName, totalAmount, currency: 'CURRENCY_KRW', payMethod: 'CARD',
      customer: {
        customerId: appUser?.uid || 'guest',
        fullName: appUser?.user_name || '고객',
        phoneNumber: '010-0000-0000',
        email: appUser?.email || '',
      },
      redirectUrl: `${window.location.origin}${window.location.pathname}?success=true`,
    })
  }

  const handleSubscribe = async () => {
    if (subscriptionTotal.invalid) {
      toast.error(t('가격 정보를 불러오지 못했습니다.'))
      return
    }

    if (!agreePenalty) {
      toast.error(t('중도 해지 및 환불 불가 정책에 동의해 주세요.'))
      return
    }

    if (subscriptionTotal.finalPrice === 0) {
      try {
        const idempotencyKey = crypto.randomUUID();
        const response = await apiFetch('/api/portone/pay-with-credits', {
          method: 'POST',
          body: JSON.stringify({
            selectedModules,
            totalAmount: subscriptionTotal.appliedCredits,
            idempotencyKey,
          }),
        })
        const data = await response.json()
        if (!response.ok) throw new Error(data.error || t('크레딧 결제 실패'))
        toast.success(t('보유 크레딧만으로 100% 결제가 완료되어 모듈 구독이 즉시 활성화되었습니다!'))
        setTimeout(() => window.location.reload(), 1500)
      } catch (error: any) {
        toast.error(error.message || t('크레딧 결제 중 오류가 발생했습니다.'))
      }
      return
    }

    try {
      const prepareResponse = await apiFetch('/api/portone/prepare-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ selectedModules }),
      })

      const prepareData = await prepareResponse.json().catch(() => null)

      if (!prepareResponse.ok) {
        toast.error(prepareData?.error || t('결제 중 오류가 발생했습니다.'))
        return
      }

      if (!prepareData || typeof prepareData.amount !== 'number' || !prepareData.paymentId) {
        toast.error(t('결제 정보를 준비하지 못했습니다.'))
        return
      }

      if (prepareData.amount !== subscriptionTotal.finalPrice) {
        toast.error(t('가격이 변경되었습니다. 새로고침 후 다시 시도해 주세요.'))
        return
      }

      const response = await requestCardPayment(
        prepareData.paymentId,
        '코빌원 모듈 구독 결제 (크레딧 차감 적용)',
        prepareData.amount
      )
      if (response?.code != null) {
        toast.error(`결제 실패: ${response.message}`)
        return
      }
      if (response && response.code == null) {
        try {
          const verifyRes = await apiFetch('/api/portone/verify', {
            method: 'POST',
            body: JSON.stringify({ paymentId: prepareData.paymentId }),
          })
          if (verifyRes.ok) {
            toast.success(t('크레딧 차감 후 차액 결제가 완료되었습니다!'))
            if (typeof window !== 'undefined' && typeof window.location?.reload === 'function') {
              setTimeout(() => window.location.reload(), 1500)
            }
          } else {
            toast.error(t('결제는 완료됐고 모듈 개통을 확인 중입니다. 잠시 후 새로고침하세요.'))
          }
        } catch {
          toast.error(t('결제는 완료됐고 모듈 개통을 확인 중입니다. 잠시 후 새로고침하세요.'))
        }
      }
    } catch (error) {
      console.error(error)
      toast.error(t('결제 중 오류가 발생했습니다.'))
    }
  }

  const handleChargeTokens = async (aiTokenAmount: number) => {
    if (aiTokenAmount < 100) {
      setAiTokenAmount(100)
      toast.error(t('낱개 충전은 최소 100개부터 가능합니다. 100개로 자동 보정되었습니다.'))
      return
    }

    setIsChargingTokens(true)
    try {
      const { finalPrice } = calculateAiTokenPrice(aiTokenAmount, aiPricingConfig)
      const paymentId = `tokens_${new Date().getTime()}`
      const prepareResponse = await apiFetch('/api/portone/prepare-token-purchase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId, tokenAmount: aiTokenAmount, amount: finalPrice }),
      })

      const prepareData = await prepareResponse.json().catch(() => null)

      if (!prepareResponse.ok) {
        toast.error(prepareData?.error || t('결제 중 오류가 발생했습니다.'))
        return
      }

      const targetPrice = typeof prepareData?.amount === 'number' ? prepareData.amount : finalPrice
      const orderName = `AI 토큰 충전 (${aiTokenAmount.toLocaleString()} Tokens)`
      const response = await requestCardPayment(
        paymentId,
        orderName,
        targetPrice
      )
      if (response?.code != null) {
        toast.error(`결제 실패: ${response.message}`)
        return
      }
      if (response) {
        toast.success(t(`${aiTokenAmount.toLocaleString()} Tokens 충전 결제가 접수되었습니다. 토큰은 잠시 후 반영됩니다.`))
        setTimeout(() => window.location.reload(), 1500)
      }
    } catch (error) {
      console.error(error)
      toast.error(t('결제 중 오류가 발생했습니다.'))
    } finally {
      setIsChargingTokens(false)
    }
  }

  return { handleChargeTokens, handleSubscribe }
}
