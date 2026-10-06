import Link from 'next/link'
import { CheckCircle2, Info } from 'lucide-react'
import type { AiTokenPackage } from './packageData'
import { CheckoutConsentBox, CheckoutConsent } from '@/components/billing/CheckoutConsentBox'

interface PackageBillingSummaryProps {
  agreePenalty: boolean | CheckoutConsent
  appliedCredits: number
  basePrice: number
  discountAmount: number
  discountRate: number
  finalPrice: number
  invalid: boolean
  isChargingTokens: boolean
  onAgreePenaltyChange: (val: any) => void
  onChargeTokens: () => void
  onSubscribe: () => void
  selectedPackage: AiTokenPackage | undefined
  serviceCredits: number
  formatCurrency: (value: number) => string
  t: (key: string) => string
  userRole?: string | null
}

export function PackageBillingSummary({
  agreePenalty, appliedCredits, basePrice, discountAmount, discountRate, finalPrice,
  invalid, isChargingTokens, onAgreePenaltyChange, onChargeTokens, onSubscribe,
  selectedPackage, serviceCredits, formatCurrency, t, userRole
}: PackageBillingSummaryProps) {
  const consent: CheckoutConsent = (typeof agreePenalty === 'object' && agreePenalty !== null)
    ? (agreePenalty as CheckoutConsent)
    : { agreed: Boolean(agreePenalty), buyer: { is_business: false } }
  const canSubscribe = consent.agreed && !invalid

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

        <CheckoutConsentBox
          consent={consent}
          onChange={onAgreePenaltyChange}
          userRole={userRole}
          t={t}
        />

        <button
          onClick={onSubscribe}
          disabled={!canSubscribe}
          className={`w-full py-4 font-bold rounded-xl flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg active:scale-[0.98] ${
            canSubscribe ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-400 cursor-not-allowed'
          }`}
        >
          <CheckCircle2 className="w-5 h-5" />
          {t('결제 및 구독 활성화')}
        </button>

        <div className="mt-3 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between text-xs">
          <span className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
            💳 {t('보유 SLA 크레딧')}
          </span>
          <span className="font-extrabold text-emerald-600 dark:text-emerald-400 font-mono text-sm">
            {formatCurrency(serviceCredits)}{t('원')}
          </span>
        </div>

        <p className="text-xs text-center text-neutral-400 mt-3 leading-relaxed">
          {t('결제일부터 1개월간 이용할 수 있습니다. 만료 전에 다시 결제하면 이어서 이용할 수 있으며, 언제든지 설정에서 해지할 수 있습니다.')}
        </p>

        {selectedPackage && (
          <div className="mt-8 p-5 bg-purple-50 dark:bg-purple-900/10 border border-purple-200 dark:border-purple-800 rounded-2xl">
            <h3 className="font-bold text-purple-900 dark:text-purple-300 mb-3 text-center">{t('선택한 AI 토큰 단건 결제')}</h3>
            <div className="mb-4 p-3 bg-white/70 dark:bg-neutral-900/70 border border-purple-100 dark:border-purple-900/30 rounded-xl text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              <div className="flex items-start gap-1.5">
                <Info className="w-3.5 h-3.5 text-neutral-400 shrink-0 mt-0.5" />
                <div>
                  <span>{t('구매한 토큰은 5년간 사용할 수 있습니다. 구매 후 7일 이내 사용하지 않았다면 전액, 그 밖에는 남은 토큰 금액의 90%를 환불받을 수 있습니다. 코빌원 안에서만 쓸 수 있고 다른 회사로 양도·현금화할 수 없습니다.')}</span>{' '}
                  <Link href="/refund" target="_blank" className="text-purple-600 dark:text-purple-400 underline hover:text-purple-700 ml-1 inline-block">
                    {t('환불정책 보기')}
                  </Link>
                </div>
              </div>
            </div>
            <button
              onClick={onChargeTokens}
              disabled={isChargingTokens}
              className="w-full py-4 font-bold rounded-xl flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg bg-purple-600 hover:bg-purple-700 text-white"
            >
              {isChargingTokens ? <span className="animate-spin text-xl">⏳</span> : <span className="text-xl">⚡</span>}
              {isChargingTokens ? t('결제 진행 중...') : t('AI 토큰 충전하기')}
            </button>
          </div>
        )}

        <div className="mt-6 p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed border border-neutral-100 dark:border-neutral-800 space-y-1">
          <h4 className="font-bold text-neutral-700 dark:text-neutral-300 mb-2">{t('구독 해지 및 서비스 정책 안내')}</h4>
          <p>• <strong>{t('14일 무상 테스트 제공:')}</strong> {t('코빌원은 결제 전 14일간의 전체 모듈 무제한 무료 체험 기간을 선제 제공합니다.')}</p>
          <p>• <strong>{t('정기 자동결제 해지:')}</strong> {t('구독 해지 신청 시 해당 결제 주기 종료일까지 서비스를 정상 이용할 수 있으며, 환불은 결제일로부터 7일 이내 정책(개인: 7일 이내 청약철회, 사업자: 7일 이내 미사용 시 환불)에 따라 적용됩니다.')}</p>
        </div>
      </div>
    </div>
  )
}
