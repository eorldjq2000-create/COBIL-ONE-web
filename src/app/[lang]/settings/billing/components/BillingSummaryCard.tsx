import React from 'react'
import { CheckCircle2 } from 'lucide-react'
import { toKstDateString } from '@/lib/kst'
import { useAuth } from '@/contexts/AuthContext'
import { CheckoutConsentBox, CheckoutConsent } from '@/components/billing/CheckoutConsentBox'

export interface ExtraSeatDetailItem {
  moduleId: string; moduleName: string; count: number; unitPrice: number; amount: number
}

interface BillingSummaryCardProps {
  agreePenalty: boolean | CheckoutConsent; aiTokenAmount: number; appliedCredits: number; basePrice: number
  discountAmount: number; discountRate: number; finalPrice: number; invalid?: boolean
  isChargingTokens: boolean; onAgreePenaltyChange: (val: any) => void
  onChargeTokens: () => void; onSubscribe: () => void; serviceCredits: number
  formatCurrency: (value: number) => string; t: (key: string) => string
  extraSeatAmount?: number; extraSeatsDetail?: ExtraSeatDetailItem[]; subscriptionEndDate?: unknown
  seatShortfall?: boolean; userRole?: string | null; couponCode?: string; couponDiscount?: number
  hasAddonSelected?: boolean
}

function parseEndDate(raw: unknown): { dateStr: string; isFuture: boolean } | null {
  if (!raw) return null
  try {
    const o = raw as Record<string, unknown>
    const d = typeof o?.toDate === 'function' ? (o.toDate as () => Date)()
      : new Date(typeof o?.seconds === 'number' ? o.seconds * 1000 : (raw as string | number | Date))
    if (!(d instanceof Date) || isNaN(d.getTime())) return null
    return { dateStr: toKstDateString(d), isFuture: d.getTime() > Date.now() }
  } catch { return null }
}

const BLUE_BOX = 'mb-4 p-3 bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-xl text-xs text-blue-800 dark:text-blue-300 font-medium'

export function BillingSummaryCard({
  agreePenalty, aiTokenAmount, appliedCredits, basePrice, discountAmount, discountRate,
  finalPrice, invalid = false, isChargingTokens, onAgreePenaltyChange, onChargeTokens,
  onSubscribe, serviceCredits, formatCurrency, t, extraSeatAmount = 0, extraSeatsDetail = [],
  subscriptionEndDate, seatShortfall = false, userRole, couponCode, couponDiscount = 0,
  hasAddonSelected = false,
}: BillingSummaryCardProps) {
  const { appUser } = useAuth()
  const effectiveRole = userRole !== undefined ? userRole : appUser?.role
  const consent: CheckoutConsent = (typeof agreePenalty === 'object' && agreePenalty !== null)
    ? (agreePenalty as CheckoutConsent)
    : { agreed: Boolean(agreePenalty), buyer: { is_business: false } }
  const isCreditBlockedByAddon = finalPrice === 0 && Boolean(hasAddonSelected)
  const canSubscribe = consent.agreed && !invalid && !seatShortfall && !isCreditBlockedByAddon
  const endInfo = parseEndDate(subscriptionEndDate)
  const shouldShowExpirationNotice = finalPrice > 0 && Boolean(endInfo?.isFuture)

  return (
    <div>
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 sticky top-24 shadow-md">
        <h2 className="text-xl font-bold mb-6">{t('월 결제 예정액')}</h2>

        <div className="space-y-3 mb-6">
          <div className="flex justify-between text-neutral-600 dark:text-neutral-400 font-medium">
            <span>{t('선택된 모듈 금액')}</span>
            <span>{formatCurrency(basePrice)}</span>
          </div>

          {discountAmount > 0 && (
            <div className="flex justify-between text-blue-600 font-bold bg-blue-50 dark:bg-blue-900/20 p-3 rounded-xl">
              <span>{t('다중 모듈 할인 (')}{discountRate * 100}%)</span>
              <span>- {formatCurrency(discountAmount)}</span>
            </div>
          )}

          {couponDiscount > 0 && (
            <div className="flex justify-between text-indigo-600 font-bold bg-indigo-50 dark:bg-indigo-900/20 p-3 rounded-xl">
              <span>{t('쿠폰 할인')}{couponCode ? ` (${couponCode})` : ''}</span>
              <span>- {formatCurrency(couponDiscount)}</span>
            </div>
          )}

          {extraSeatAmount > 0 && (
            <div className="flex justify-between text-neutral-600 dark:text-neutral-400 font-medium">
              <span>{t('추가 좌석 금액')}</span>
              <span>+ {formatCurrency(extraSeatAmount)}</span>
            </div>
          )}

          {extraSeatsDetail.map((detail) => (
            <div key={detail.moduleId} className="flex justify-between text-xs text-neutral-500 pl-2">
              <span>{t('추가 인원')} ({detail.moduleName} {detail.count}{t('명')})</span>
              <span>+ {formatCurrency(detail.amount)}</span>
            </div>
          ))}

          {serviceCredits > 0 && (
            <div className="flex justify-between text-green-600 font-bold bg-green-50 dark:bg-green-900/20 p-3 rounded-xl">
              <span>{t('SLA 서비스 크레딧 적용')}</span>
              <span>- {formatCurrency(appliedCredits)}</span>
            </div>
          )}
        </div>

        <div className="flex justify-between items-end mb-6">
          <span className="text-lg font-bold">{t('최종 결제 금액')}</span>
          <div className="text-right">
            {invalid ? (
              <span className="text-sm font-bold text-red-500">{t('가격 정보를 불러오지 못했습니다')}</span>
            ) : (
              <>
                <span className="text-3xl font-extrabold text-blue-600 tracking-tight">{formatCurrency(finalPrice)}</span>
                <span className="text-sm text-neutral-500 block mt-1">{t('/ 월 (VAT 포함)')}</span>
              </>
            )}
          </div>
        </div>

        {shouldShowExpirationNotice ? (
          <div className={BLUE_BOX}>
            <span>ℹ️ {t('기존 남은 이용 기간(~{date})에 이어 새 이용 기간이 연장되거나 일할 계산됩니다.').replace('{date}', endInfo!.dateStr)}</span>
          </div>
        ) : (
          <div className={BLUE_BOX}>
            <span>ℹ️ {t('오늘부터 새 결제 기간이 시작됩니다.')}</span>
          </div>
        )}

        {seatShortfall && (
          <div className="mb-4 p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-800 rounded-xl text-xs text-red-700 dark:text-red-300 font-medium">
            <span>⚠️ {t('현재 배정된 인원보다 적은 좌석으로는 결제할 수 없습니다. 추가 인원을 늘려주세요.')}</span>
          </div>
        )}

        {isCreditBlockedByAddon && (
          <div className="mb-4 p-3 bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-800 dark:text-amber-300 font-medium">
            <span>⚠️ {t('부가 옵션은 카드 결제로만 구매·갱신할 수 있습니다')}</span>
          </div>
        )}

        <CheckoutConsentBox consent={consent} onChange={onAgreePenaltyChange} userRole={effectiveRole} t={t} />

        <button
          onClick={onSubscribe}
          disabled={!canSubscribe}
          className={`w-full py-4 font-bold rounded-xl flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg active:scale-[0.98] ${
            canSubscribe ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-400 cursor-not-allowed'
          }`}
        >
          <CheckCircle2 className="w-5 h-5" />
          {isCreditBlockedByAddon ? t('부가 옵션은 카드 결제 필요') : t('결제 및 구독 활성화')}
        </button>

        <div className="mt-3 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
            <span>💳 </span>
            <span>{t('보유 SLA 크레딧')}</span>
          </span>
          <span className="font-extrabold text-emerald-600 dark:text-emerald-400 font-mono text-sm">
            {formatCurrency(serviceCredits)}{t('원')}
          </span>
        </div>

        <p className="text-xs text-center text-neutral-400 mt-3 leading-relaxed">
          {t('결제일부터 1개월간 이용할 수 있습니다. 만료 전에 다시 결제하면 이어서 이용할 수 있으며, 언제든지 설정에서 해지할 수 있습니다.')}
        </p>

        <div className="mt-8 p-5 bg-purple-50 dark:bg-purple-900/10 border border-purple-200 dark:border-purple-800 rounded-2xl">
          <h3 className="font-bold text-purple-900 dark:text-purple-300 mb-3 text-center">{t('선택한 AI 토큰 단건 결제')}</h3>
          <button
            onClick={onChargeTokens}
            disabled={isChargingTokens || aiTokenAmount < 100}
            className={`w-full py-4 font-bold rounded-xl flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg ${
              aiTokenAmount >= 100 ? 'bg-purple-600 hover:bg-purple-700 text-white' : 'bg-neutral-300 text-neutral-500 cursor-not-allowed'
            }`}
          >
            {isChargingTokens ? <span className="animate-spin text-xl">⏳</span> : <span className="text-xl">⚡</span>}
            {isChargingTokens ? t('결제 진행 중...') : t("{value0} Tokens 충전하기").replace('{value0}', () => String(aiTokenAmount.toLocaleString()))}
          </button>
        </div>

        <div className="mt-6 p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed border border-neutral-100 dark:border-neutral-800 space-y-1">
          <h4 className="font-bold text-neutral-700 dark:text-neutral-300 mb-2">{t('구독 해지 및 서비스 정책 안내')}</h4>
          <p>• <strong>{t('14일 무상 테스트 제공:')}</strong> {t('코빌원은 결제 전 14일간의 전체 모듈 무제한 무료 체험 기간을 선제 제공합니다.')}</p>
          <p>• <strong>{t('정기 자동결제 해지:')}</strong> {t('구독 해지 신청 시 해당 결제 주기 종료일까지 서비스를 정상 이용할 수 있으며, 환불은 결제일로부터 7일 이내 정책(개인: 7일 이내 청약철회, 사업자: 7일 이내 미사용 시 환불)에 따라 적용됩니다.')}</p>
        </div>
      </div>
    </div>
  )
}
