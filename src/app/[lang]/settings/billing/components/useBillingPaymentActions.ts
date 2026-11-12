import { useRef } from 'react'
import { toast } from 'sonner'
import { AiPricingConfig, calculateAiTokenPrice } from './billingData'
import { payWithCredits } from './payWithCreditsFlow'
import { useAutoPayCheckout } from './useAutoPayCheckout'
import { CheckoutConsent } from '@/components/billing/CheckoutConsentBox'
import { canUseV2ModulePurchase, runV2ModulePurchase } from './v2ModulePurchase'
import { chargeTokensV2 } from './v2TokenPurchase'
import type { RightsView } from '@/lib/subscription/modulePurchaseView'

declare global {
  interface Window {
    PortOne?: {
      requestPayment: (r: Record<string, unknown>) => Promise<{ code?: string; message?: string }>
      requestIssueBillingKey?: (r: Record<string, unknown>) => Promise<{ code?: string; message?: string; billingKey?: string }>
    }
  }
}

interface UseBillingPaymentActionsOptions {
  agreePenalty: boolean | CheckoutConsent; aiPricingConfig: AiPricingConfig
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>; appUser: any
  selectedModules: Record<string, boolean>; extraSeats?: Record<string, number>
  setExtraSeats?: (updater: (prev: Record<string, number>) => Record<string, number>) => void
  seatStatus?: { modules?: Record<string, { included?: number; unitPrice?: number }> } | null
  setAiTokenAmount: (amount: number) => void; setIsChargingTokens: (isCharging: boolean) => void
  subscriptionTotal: { appliedCredits: number; finalPrice: number; invalid: boolean; invalidReason?: string }
  t: (key: string) => string; couponCode?: string; serverRights?: RightsView | null
}

function filterExtraSeats(modules: Record<string, boolean>, seats?: Record<string, number>) {
  if (!seats) return undefined
  const out: Record<string, number> = {}
  for (const [k, v] of Object.entries(seats)) if (modules[k] && typeof v === 'number' && v > 0) out[k] = Math.floor(v)
  return Object.keys(out).length > 0 ? out : undefined
}

export function useBillingPaymentActions({
  agreePenalty, aiPricingConfig, apiFetch, appUser, selectedModules, extraSeats,
  setExtraSeats, seatStatus, setAiTokenAmount, setIsChargingTokens, subscriptionTotal, t, couponCode: defaultCoupon, serverRights,
}: UseBillingPaymentActionsOptions) {
  const attemptKeyRef = useRef<string | null>(null)
  const isSubscribingRef = useRef(false)
  const tokenKeyRef = useRef<string | null>(null)
  const autoPay = useAutoPayCheckout({ apiFetch, t })

  const adjustShortfall = (data: any) => {
    const mod = data?.module, req = typeof data?.required === 'number' ? data.required : 0
    const inc = seatStatus?.modules?.[mod]?.included ?? 5, needed = Math.max(0, req - inc)
    const unitPrice = Number(seatStatus?.modules?.[mod]?.unitPrice || 0)
    if (!mod || needed <= 0) return false
    if (unitPrice > 0) {
      if (setExtraSeats) {
        setExtraSeats((prev) => ({ ...prev, [mod]: Math.max(prev[mod] || 0, needed) }))
        toast.error(t('배정 인원 충족을 위해 추가 인원을 조정했습니다. ({req}명 필요, 추가 +{needed}명)').replace('{req}', String(req)).replace('{needed}', String(needed)))
        return true
      }
    } else {
      toast.error(t('추가 인원 판매 전 — 이 모듈 배정을 {n}명 줄이세요').replace('{n}', String(needed)))
      return true
    }
    return false
  }

  const requestCardPayment = async (paymentId: string, orderName: string, totalAmount: number) => {
    if (!window.PortOne) { toast.error(t('결제 모듈을 불러올 수 없습니다. 화면을 새로고침해 주세요.')); return null }
    return window.PortOne.requestPayment({
      storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID, channelKey: process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY,
      paymentId, orderName, totalAmount, currency: 'CURRENCY_KRW', payMethod: 'CARD',
      customer: { customerId: appUser?.uid || 'guest', fullName: appUser?.user_name || '고객', phoneNumber: '010-0000-0000', email: appUser?.email || '' },
      redirectUrl: `${window.location.origin}${window.location.pathname}?success=true`,
    })
  }

  const handleSubscribe = async (passedCouponCode?: string) => {
    if (isSubscribingRef.current) return
    isSubscribingRef.current = true
    try {
      if (subscriptionTotal.invalid) { toast.error(t('가격 정보를 불러오지 못했습니다.')); return }
      const consent: CheckoutConsent = (typeof agreePenalty === 'object' && agreePenalty !== null)
        ? (agreePenalty as CheckoutConsent)
        : { agreed: Boolean(agreePenalty), buyer: { is_business: false } }
      if (!consent.agreed) { toast.error(t('환불 정책 및 결제 조건에 동의해 주세요.')); return }

      const filteredSeats = filterExtraSeats(selectedModules, extraSeats)
      if (!attemptKeyRef.current) attemptKeyRef.current = crypto.randomUUID()
      const idempotencyKey = attemptKeyRef.current

      const creditPay = () => payWithCredits({
        apiFetch, selectedModules, filteredSeats, totalAmount: subscriptionTotal.appliedCredits,
        idempotencyKey, attemptKeyRef, adjustShortfall, t,
      })
      if (subscriptionTotal.finalPrice === 0) {
        const hasAddon = Object.entries(selectedModules || {}).some(([k, v]) => k.startsWith('addon_') && Boolean(v))
        if (hasAddon) {
          toast.error(t('부가 옵션은 카드 결제로만 구매·갱신할 수 있습니다.'))
          return
        }
        await creditPay()
        return
      }

      const activeCoupon = passedCouponCode || defaultCoupon
      if (canUseV2ModulePurchase({ serverRights, selectedModules, consent, coupon: activeCoupon, filteredSeats })) {
        await runV2ModulePurchase({ serverRights: serverRights as RightsView, selectedModules, idempotencyKey, attemptKeyRef, requestCardPayment, t }); return
      }
      const prepareBody: Record<string, unknown> = { selectedModules }
      if (activeCoupon) prepareBody.coupon_code = activeCoupon
      if (filteredSeats) prepareBody.extraSeats = filteredSeats
      if (consent.buyer) {
        prepareBody.is_business = Boolean(consent.buyer.is_business)
        if (consent.buyer.brn) prepareBody.brn = consent.buyer.brn
        prepareBody.buyer = consent.buyer
      }
      const prepareResponse = await apiFetch('/api/portone/prepare-subscription', {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
        body: JSON.stringify(prepareBody),
      })
      const prepareData = await prepareResponse.json().catch(() => null)

      if (!prepareResponse.ok) {
        if (prepareResponse.status === 400 && prepareData?.error === 'Use pay-with-credits') { await creditPay(); return }
        if (prepareResponse.status === 409) attemptKeyRef.current = null
        if (prepareData?.error === 'SEAT_BELOW_ASSIGNED') {
          if (!adjustShortfall(prepareData)) toast.error(t('현재 배정된 인원이 구매 정원보다 많습니다. 추가 좌석을 늘리거나 직원 배정을 조정한 후 다시 시도해 주세요.'))
        } else if (prepareData?.error === 'EXTRA_SEATS_NOT_FOR_SALE') {
          toast.error(t('추가 좌석을 판매하지 않는 모듈입니다.'))
        } else if (prepareData?.error === 'MIDTERM_DOWNGRADE') {
          toast.error(t('구독 기간 중에는 모듈·좌석을 줄일 수 없습니다. 만료일 이후 갱신 때 변경해 주세요.'))
        } else {
          toast.error(prepareData?.message || prepareData?.error || t('결제 중 오류가 발생했습니다.'))
        }
        return
      }

      if (!prepareData || typeof prepareData.amount !== 'number' || !prepareData.paymentId) {
        toast.error(t('결제 정보를 준비하지 못했습니다.')); return
      }
      if (prepareData.mid_term === true) {
        const msg = t('기간 중 변경은 남은 기간만큼 일할 결제됩니다. 이번 결제 금액: {amount}원 (만료일 유지). 진행할까요?').replace('{amount}', prepareData.amount.toLocaleString())
        if (!window.confirm(msg)) return
      } else if (!activeCoupon && prepareData.amount !== subscriptionTotal.finalPrice) {
        toast.error(t('가격이 변경되었습니다. 새로고침 후 다시 시도해 주세요.')); return
      }

      if (consent.payMethod === 'auto') {
        await autoPay.run(prepareData.paymentId, { customerId: appUser?.uid || 'guest', fullName: appUser?.user_name || '고객', email: appUser?.email || '' }, consent)
        return
      }

      const response = await requestCardPayment(prepareData.paymentId, '코빌원 모듈 구독 결제 (크레딧 차감 적용)', prepareData.amount)
      if (response?.code != null) { toast.error(`결제 실패: ${response.message}`); return }
      if (response && response.code == null) {
        const verifyRes = await apiFetch('/api/portone/verify', { method: 'POST', body: JSON.stringify({ paymentId: prepareData.paymentId }) }).catch(() => null)
        if (verifyRes?.ok) {
          attemptKeyRef.current = null
          toast.success(t('크레딧 차감 후 차액 결제가 완료되었습니다!'))
          setTimeout(() => window.location.reload(), 1500)
        } else {
          toast.error(t('결제는 완료됐으나 개통할 수 없어 환불 예정입니다 — 고객센터 안내'))
        }
      }
    } catch (error) {
      console.error(error); toast.error(t('결제 중 오류가 발생했습니다.'))
    } finally {
      isSubscribingRef.current = false
    }
  }

  const handleChargeTokens = async (aiTokenAmount: number) => {
    if (aiTokenAmount < 100) { setAiTokenAmount(100); toast.error(t('낱개 충전은 최소 100개부터 가능합니다. 100개로 자동 보정되었습니다.')); return }
    if (serverRights) { await chargeTokensV2({ quantity: aiTokenAmount, keyRef: tokenKeyRef, setIsChargingTokens, requestCardPayment, t }); return }
    setIsChargingTokens(true)
    try {
      const { finalPrice } = calculateAiTokenPrice(aiTokenAmount, aiPricingConfig)
      const paymentId = `tokens_${new Date().getTime()}`
      const prepareResponse = await apiFetch('/api/portone/prepare-token-purchase', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId, tokenAmount: aiTokenAmount, amount: finalPrice }),
      })
      const prepareData = await prepareResponse.json().catch(() => null)
      if (!prepareResponse.ok) { toast.error(prepareData?.error || t('결제 중 오류가 발생했습니다.')); return }
      const targetPrice = typeof prepareData?.amount === 'number' ? prepareData.amount : finalPrice
      const response = await requestCardPayment(paymentId, `AI 토큰 충전 (${aiTokenAmount.toLocaleString()} Tokens)`, targetPrice)
      if (response?.code != null) { toast.error(`결제 실패: ${response.message}`); return }
      if (response) {
        toast.success(t("{value0} Tokens 충전 결제가 접수되었습니다. 토큰은 잠시 후 반영됩니다.").replace('{value0}', () => String(aiTokenAmount.toLocaleString())))
        setTimeout(() => window.location.reload(), 1500)
      }
    } catch (error) {
      console.error(error); toast.error(t('결제 중 오류가 발생했습니다.'))
    } finally {
      setIsChargingTokens(false)
    }
  }

  return { handleChargeTokens, handleSubscribe }
}
