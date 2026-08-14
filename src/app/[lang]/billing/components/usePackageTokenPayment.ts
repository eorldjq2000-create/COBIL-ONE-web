import { toast } from 'sonner'
import type { AiTokenPackage } from './packageData'

interface UsePackageTokenPaymentOptions {
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
  appUser: any
  selectedPackage: AiTokenPackage | undefined
  setIsChargingTokens: (isCharging: boolean) => void
  t: (key: string) => string
}

export function usePackageTokenPayment({
  apiFetch,
  appUser,
  selectedPackage,
  setIsChargingTokens,
  t,
}: UsePackageTokenPaymentOptions) {
  const handleChargeTokens = async () => {
    if (!selectedPackage) {
      toast.error('충전할 AI 토큰 패키지를 선택해주세요.')
      return
    }
    if (!window.PortOne) {
      toast.error(t('결제 모듈을 불러올 수 없습니다. 화면을 새로고침해 주세요.'))
      return
    }

    setIsChargingTokens(true)
    const paymentId = `tokens_${new Date().getTime()}`
    try {
      const prepareResponse = await apiFetch('/api/portone/prepare-token-purchase', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          paymentId,
          tokenAmount: selectedPackage.tokens,
          amount: selectedPackage.price,
        }),
      })
      if (!prepareResponse.ok) {
        const errorData = await prepareResponse.json().catch(() => ({}))
        throw new Error(errorData.error || '결제 정보 사전 등록 실패')
      }

      const response = await window.PortOne.requestPayment({
        storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID,
        channelKey: process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY,
        paymentId,
        orderName: `AI 토큰 충전 (${selectedPackage.name})`,
        totalAmount: selectedPackage.price,
        currency: 'CURRENCY_KRW',
        payMethod: 'CARD',
        customer: {
          customerId: appUser?.uid || 'guest',
          fullName: appUser?.user_name || '고객',
          phoneNumber: '010-0000-0000',
          email: appUser?.email || '',
        },
        redirectUrl: `${window.location.origin}${window.location.pathname}?success=true`,
      })
      if (response?.code != null) {
        toast.error(`결제 실패: ${response.message}`)
        return
      }
      toast.success(`${selectedPackage.name} 충전 요청이 완료되었습니다. 결제 확인 후 토큰이 자동 반영됩니다.`)
    } catch (error: any) {
      console.error(error)
      toast.error(error.message || t('결제 중 오류가 발생했습니다.'))
    } finally {
      setIsChargingTokens(false)
    }
  }

  return handleChargeTokens
}
