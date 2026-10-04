import type { MutableRefObject } from 'react'
import { toast } from 'sonner'

interface PayWithCreditsOptions {
  apiFetch: (url: string, options?: RequestInit) => Promise<Response>
  selectedModules: Record<string, boolean>
  filteredSeats?: Record<string, number>
  totalAmount: number
  idempotencyKey: string
  attemptKeyRef: MutableRefObject<string | null>
  adjustShortfall: (data: any) => boolean
  t: (key: string) => string
}

export async function payWithCredits({
  apiFetch, selectedModules, filteredSeats, totalAmount, idempotencyKey, attemptKeyRef, adjustShortfall, t,
}: PayWithCreditsOptions) {
  let res: Response | null = null
  try {
    const body: Record<string, unknown> = { selectedModules, totalAmount, idempotencyKey }
    if (filteredSeats) body.extraSeats = filteredSeats
    res = await apiFetch('/api/portone/pay-with-credits', { method: 'POST', body: JSON.stringify(body) })
    const data = await res.json().catch(() => null)
    if (res.status < 500) attemptKeyRef.current = null
    if (!res.ok) {
      if (data?.error === 'SEAT_BELOW_ASSIGNED' && adjustShortfall(data)) return
      if (data?.error === 'SEAT_BELOW_ASSIGNED') {
        throw new Error(t('현재 배정된 인원이 구매 정원보다 많습니다. 추가 좌석을 늘리거나 직원 배정을 조정한 후 다시 시도해 주세요.'))
      }
      if (data?.error === 'MIDTERM_DOWNGRADE') {
        throw new Error(t('구독 기간 중에는 모듈·좌석을 줄일 수 없습니다. 만료일 이후 갱신 때 변경해 주세요.'))
      }
      throw new Error(data?.error === 'EXTRA_SEATS_NOT_FOR_SALE' ? t('추가 좌석을 판매하지 않는 모듈입니다.') : (data?.error || t('크레딧 결제 실패')))
    }
    toast.success(t('보유 크레딧만으로 100% 결제가 완료되어 모듈 구독이 즉시 활성화되었습니다!'))
    setTimeout(() => window.location.reload(), 1500)
  } catch (error: any) {
    if (res && res.status < 500) attemptKeyRef.current = null
    toast.error(error.message || t('크레딧 결제 중 오류가 발생했습니다.'))
  }
}
