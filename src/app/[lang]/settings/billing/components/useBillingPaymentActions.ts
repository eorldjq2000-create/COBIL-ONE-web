import { useRef } from 'react'
import { toast } from 'sonner'
import { AiPricingConfig, calculateAiTokenPrice } from './billingData'

declare global {
  interface Window {
    PortOne?: { requestPayment: (request: Record<string, unknown>) => Promise<{ code?: string; message?: string }> }
  }
}

interface UseBillingPaymentActionsOptions {
  agreePenalty: boolean; aiPricingConfig: AiPricingConfig
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>; appUser: any
  selectedModules: Record<string, boolean>; extraSeats?: Record<string, number>
  setExtraSeats?: (updater: (prev: Record<string, number>) => Record<string, number>) => void
  seatStatus?: { modules?: Record<string, { included?: number; unitPrice?: number }> } | null
  setAiTokenAmount: (amount: number) => void; setIsChargingTokens: (isCharging: boolean) => void
  subscriptionTotal: { appliedCredits: number; finalPrice: number; invalid: boolean; invalidReason?: string }
  t: (key: string) => string
}

function filterExtraSeats(modules: Record<string, boolean>, seats?: Record<string, number>) {
  if (!seats) return undefined
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(seats)) {
    if (modules[k] && typeof v === 'number' && v > 0) out[k] = Math.floor(v)
  }
  return Object.keys(out).length > 0 ? out : undefined
}

export function useBillingPaymentActions({
  agreePenalty, aiPricingConfig, apiFetch, appUser, selectedModules, extraSeats,
  setExtraSeats, seatStatus, setAiTokenAmount, setIsChargingTokens, subscriptionTotal, t,
}: UseBillingPaymentActionsOptions) {
  const attemptKeyRef = useRef<string | null>(null)
  const isSubscribingRef = useRef(false)

  const adjustShortfall = (data: any) => {
    const mod = data?.module
    const req = typeof data?.required === 'number' ? data.required : 0
    const inc = seatStatus?.modules?.[mod]?.included ?? 5
    const needed = Math.max(0, req - inc)
    const unitPrice = Number(seatStatus?.modules?.[mod]?.unitPrice || 0)
    if (!mod || needed <= 0) return false
    if (unitPrice > 0) {
      if (setExtraSeats) {
        setExtraSeats((prev) => ({ ...prev, [mod]: Math.max(prev[mod] || 0, needed) }))
        toast.error(t('배정 인원 충족을 위해 추가 인원을 조정했습니다. ({req}명 필요, 추가 +{needed}명)').replace('{req}', String(req)).replace('{needed}', String(needed)))
        return true
      }
    } else {
      toast.error(t('추가 인원 판매 전 — 이 모듈 배정을 n명 줄이세요').replace('{n}', String(needed)).replace('n명', `${needed}명`).replace(/\bn\b/, String(needed)))
      return true
    }
    return false
  }

  const requestCardPayment = async (paymentId: string, orderName: string, totalAmount: number) => {
    if (!window.PortOne) {
      toast.error(t('결제 모듈을 불러올 수 없습니다. 화면을 새로고침해 주세요.')); return null
    }
    return window.PortOne.requestPayment({
      storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID, channelKey: process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY,
      paymentId, orderName, totalAmount, currency: 'CURRENCY_KRW', payMethod: 'CARD',
      customer: { customerId: appUser?.uid || 'guest', fullName: appUser?.user_name || '고객', phoneNumber: '010-0000-0000', email: appUser?.email || '' },
      redirectUrl: `${window.location.origin}${window.location.pathname}?success=true`,
    })
  }

  const handleSubscribe = async () => {
    if (isSubscribingRef.current) return
    isSubscribingRef.current = true
    try {
      if (subscriptionTotal.invalid) { toast.error(t('가격 정보를 불러오지 못했습니다.')); return }
      if (!agreePenalty) { toast.error(t('중도 해지 및 환불 불가 정책에 동의해 주세요.')); return }

      const filteredSeats = filterExtraSeats(selectedModules, extraSeats)
      if (!attemptKeyRef.current) attemptKeyRef.current = crypto.randomUUID()
      const idempotencyKey = attemptKeyRef.current

      if (subscriptionTotal.finalPrice === 0) {
        let res: Response | null = null
        try {
          const body: Record<string, unknown> = { selectedModules, totalAmount: subscriptionTotal.appliedCredits, idempotencyKey }
          if (filteredSeats) body.extraSeats = filteredSeats
          res = await apiFetch('/api/portone/pay-with-credits', { method: 'POST', body: JSON.stringify(body) })
          const data = await res.json().catch(() => null)
          if (res.status < 500) attemptKeyRef.current = null
          if (!res.ok) {
            if (data?.error === 'SEAT_BELOW_ASSIGNED' && adjustShortfall(data)) return
            if (data?.error === 'SEAT_BELOW_ASSIGNED') {
              throw new Error(t('현재 배정된 인원이 구매 정원보다 많습니다. 추가 좌석을 늘리거나 직원 배정을 조정한 후 다시 시도해 주세요.'))
            }
            throw new Error(data?.error === 'EXTRA_SEATS_NOT_FOR_SALE' ? t('추가 좌석을 판매하지 않는 모듈입니다.') : (data?.error || t('크레딧 결제 실패')))
          }
          toast.success(t('보유 크레딧만으로 100% 결제가 완료되어 모듈 구독이 즉시 활성화되었습니다!'))
          setTimeout(() => window.location.reload(), 1500)
        } catch (error: any) {
          if (res && res.status < 500) attemptKeyRef.current = null
          toast.error(error.message || t('크레딧 결제 중 오류가 발생했습니다.'))
        }
        return
      }

      const prepareBody: Record<string, unknown> = { selectedModules }
      if (filteredSeats) prepareBody.extraSeats = filteredSeats
      const prepareResponse = await apiFetch('/api/portone/prepare-subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(prepareBody),
      })
      const prepareData = await prepareResponse.json().catch(() => null)

      if (!prepareResponse.ok) {
        if (prepareResponse.status === 409) attemptKeyRef.current = null
        if (prepareData?.error === 'SEAT_BELOW_ASSIGNED') {
          if (!adjustShortfall(prepareData)) {
            toast.error(t('현재 배정된 인원이 구매 정원보다 많습니다. 추가 좌석을 늘리거나 직원 배정을 조정한 후 다시 시도해 주세요.'))
          }
        } else if (prepareData?.error === 'EXTRA_SEATS_NOT_FOR_SALE') {
          toast.error(t('추가 좌석을 판매하지 않는 모듈입니다.'))
        } else {
          toast.error(prepareData?.message || prepareData?.error || t('결제 중 오류가 발생했습니다.'))
        }
        return
      }

      if (!prepareData || typeof prepareData.amount !== 'number' || !prepareData.paymentId) {
        toast.error(t('결제 정보를 준비하지 못했습니다.')); return
      }
      if (prepareData.amount !== subscriptionTotal.finalPrice) {
        toast.error(t('가격이 변경되었습니다. 새로고침 후 다시 시도해 주세요.')); return
      }

      const response = await requestCardPayment(
        prepareData.paymentId, '코빌원 모듈 구독 결제 (크레딧 차감 적용)', prepareData.amount
      )
      if (response?.code != null) { toast.error(`결제 실패: ${response.message}`); return }
      if (response && response.code == null) {
        const verifyRes = await apiFetch('/api/portone/verify', {
          method: 'POST', body: JSON.stringify({ paymentId: prepareData.paymentId }),
        }).catch(() => null)
        if (verifyRes?.ok) {
          attemptKeyRef.current = null
          toast.success(t('크레딧 차감 후 차액 결제가 완료되었습니다!'))
          setTimeout(() => window.location.reload(), 1500)
        } else {
          toast.error(t('결제는 완료됐으나 개통할 수 없어 환불 예정입니다 — 고객센터 안내'))
        }
      }
    } catch (error) {
      console.error(error)
      toast.error(t('결제 중 오류가 발생했습니다.'))
    } finally {
      isSubscribingRef.current = false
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
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId, tokenAmount: aiTokenAmount, amount: finalPrice }),
      })
      const prepareData = await prepareResponse.json().catch(() => null)
      if (!prepareResponse.ok) {
        toast.error(prepareData?.error || t('결제 중 오류가 발생했습니다.'))
        return
      }
      const targetPrice = typeof prepareData?.amount === 'number' ? prepareData.amount : finalPrice
      const orderName = `AI 토큰 충전 (${aiTokenAmount.toLocaleString()} Tokens)`
      const response = await requestCardPayment(paymentId, orderName, targetPrice)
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
