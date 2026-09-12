import { CheckCircle2 } from 'lucide-react'

interface BillingSummaryCardProps {
  agreePenalty: boolean
  aiTokenAmount: number
  appliedCredits: number
  basePrice: number
  discountAmount: number
  discountRate: number
  finalPrice: number
  invalid?: boolean
  isChargingTokens: boolean
  onAgreePenaltyChange: (isAgreed: boolean) => void
  onChargeTokens: () => void
  onSubscribe: () => void
  serviceCredits: number
  formatCurrency: (value: number) => string
  t: (key: string) => string
}

export function BillingSummaryCard({
  agreePenalty,
  aiTokenAmount,
  appliedCredits,
  basePrice,
  discountAmount,
  discountRate,
  finalPrice,
  invalid = false,
  isChargingTokens,
  onAgreePenaltyChange,
  onChargeTokens,
  onSubscribe,
  serviceCredits,
  formatCurrency,
  t,
}: BillingSummaryCardProps) {
  const canSubscribe = agreePenalty && !invalid
  return <div><div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 sticky top-24 shadow-md">
    <h2 className="text-xl font-bold mb-6">{t('월 결제 예정액')}</h2>
    <div className="space-y-3 mb-6"><div className="flex justify-between text-neutral-600 dark:text-neutral-400 font-medium"><span>{t('선택된 모듈 금액')}</span><span>{formatCurrency(basePrice)}</span></div>{discountAmount > 0 && <div className="flex justify-between text-blue-600 font-bold bg-blue-50 dark:bg-blue-900/20 p-3 rounded-xl"><span>{t('다중 모듈 할인 (')}{discountRate * 100}%)</span><span>- {formatCurrency(discountAmount)}</span></div>}{serviceCredits > 0 && <div className="flex justify-between text-green-600 font-bold bg-green-50 dark:bg-green-900/20 p-3 rounded-xl"><span>{t('SLA 서비스 크레딧 적용')}</span><span>- {formatCurrency(appliedCredits)}</span></div>}</div>
    <div className="flex justify-between items-end mb-6"><span className="text-lg font-bold">{t('최종 결제 금액')}</span><div className="text-right">{invalid ? <span className="text-sm font-bold text-red-500">{t('가격 정보를 불러오지 못했습니다')}</span> : <><span className="text-3xl font-extrabold text-blue-600 tracking-tight">{formatCurrency(finalPrice)}</span><span className="text-sm text-neutral-500 block mt-1">{t('/ 월 (VAT 포함)')}</span></>}</div></div>
    <div className="mb-6 p-4 bg-red-50/50 dark:bg-red-900/10 rounded-xl border border-red-100 dark:border-red-900/30"><label className="flex items-start gap-3 cursor-pointer"><input type="checkbox" className="mt-1 w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 shrink-0" checked={agreePenalty} onChange={event => onAgreePenaltyChange(event.target.checked)} /><span className="text-sm text-neutral-700 dark:text-neutral-300 leading-tight">{t('[필수] 결제 후 7일이 경과했거나 시스템 사용 이력이 존재할 경우 당월 중도 환불 및 일할 정산은 전면 불가함을 확인하였으며, 서비스 환불 정책에 동의합니다.')}</span></label></div>
    <button onClick={onSubscribe} disabled={!canSubscribe} className={`w-full py-4 font-bold rounded-xl flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg active:scale-[0.98] ${canSubscribe ? 'bg-blue-600 hover:bg-blue-700 text-white' : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-400 cursor-not-allowed'}`}><CheckCircle2 className="w-5 h-5" />{t('결제 및 구독 활성화')}</button>
    <div className="mt-3 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between text-xs"><span className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">💳 {t('보유 SLA 크레딧')}</span><span className="font-extrabold text-emerald-600 dark:text-emerald-400 font-mono text-sm">{formatCurrency(serviceCredits)}{t('원')}</span></div>
    <p className="text-xs text-center text-neutral-400 mt-3 leading-relaxed">{t('구독 활성화 시 카드 정보가 안전하게 저장되며, 매월 동일한 일자에 자동 결제됩니다. 언제든지 설정에서 구독을 해지하실 수 있습니다.')}</p>
    <div className="mt-8 p-5 bg-purple-50 dark:bg-purple-900/10 border border-purple-200 dark:border-purple-800 rounded-2xl"><h3 className="font-bold text-purple-900 dark:text-purple-300 mb-3 text-center">{t('선택한 AI 토큰 단건 결제')}</h3><button onClick={onChargeTokens} disabled={isChargingTokens || aiTokenAmount < 100} className={`w-full py-4 font-bold rounded-xl flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg ${aiTokenAmount >= 100 ? 'bg-purple-600 hover:bg-purple-700 text-white' : 'bg-neutral-300 text-neutral-500 cursor-not-allowed'}`}>{isChargingTokens ? <span className="animate-spin text-xl">⏳</span> : <span className="text-xl">⚡</span>}{isChargingTokens ? t('결제 진행 중...') : t(`${aiTokenAmount.toLocaleString()} Tokens 충전하기`)}</button></div>
    <div className="mt-6 p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed border border-neutral-100 dark:border-neutral-800 space-y-1"><h4 className="font-bold text-neutral-700 dark:text-neutral-300 mb-2">{t('구독 해지 및 서비스 정책 안내')}</h4><p>• <strong>{t('14일 무상 테스트 제공:')}</strong> {t('코빌원은 결제 전 14일간의 전체 모듈 무제한 무료 체험 기간을 선제 제공합니다.')}</p><p>• <strong>{t('정기 자동결제 해지:')}</strong> {t('결제 후 서비스 이용 특성상 중도 환불은 제공되지 않으며, 구독 해지 신청 시 해당 결제 주기 종료일까지 서비스 정상 이용 후 익월부터 자동 결제가 정지됩니다.')}</p></div>
  </div></div>
}
