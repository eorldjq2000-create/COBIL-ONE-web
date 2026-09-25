import Link from 'next/link'
import { Check, Info } from 'lucide-react'
import type { BillingModule } from './billingData'

interface ModuleSelectionAndTokenPurchaseProps {
  aiTokenAmount: number
  aiTokenPrice: { discountRate: number; finalPrice: number; originalPrice: number }
  modules: BillingModule[]
  onAiTokenAmountChange: (amount: number) => void
  onAiTokenAmountBlur: () => void
  onToggleModule: (moduleId: string) => void
  pricePerToken: number
  selectedModules: Record<string, boolean>
  formatCurrency: (value: number) => string
  t: (key: string) => string
}

export function ModuleSelectionAndTokenPurchase({
  aiTokenAmount,
  aiTokenPrice,
  modules,
  onAiTokenAmountBlur,
  onAiTokenAmountChange,
  onToggleModule,
  pricePerToken,
  selectedModules,
  formatCurrency,
  t,
}: ModuleSelectionAndTokenPurchaseProps) {
  return <div className="lg:col-span-2 space-y-4">
    <h2 className="text-xl font-bold mb-4">{t('선택 가능한 ERP 모듈')}</h2>
    {modules.map(module => {
      const isSelected = selectedModules[module.id]
      return <div key={module.id} onClick={() => onToggleModule(module.id)} className={`p-5 border-2 rounded-2xl transition-all flex items-start gap-4 ${module.required ? 'opacity-90 bg-neutral-50 dark:bg-neutral-900/50 cursor-default' : 'cursor-pointer hover:border-blue-400'} ${isSelected ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-900/10 shadow-sm' : 'border-neutral-200 dark:border-neutral-800'}`}>
        <div className={`mt-1 w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-colors ${isSelected ? 'bg-blue-600 border-blue-600 text-white shadow-sm' : 'border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900'}`}>{isSelected && <Check className="w-4 h-4 stroke-[3]" />}</div>
        <div className="flex-1"><div className="flex flex-col sm:flex-row sm:justify-between sm:items-center mb-1 gap-2"><div className="flex items-center gap-2"><div className="text-blue-600 dark:text-blue-400">{module.icon}</div><h3 className="font-bold text-lg">{module.nameKey && t(module.nameKey) !== module.nameKey ? t(module.nameKey) : t(module.name)}</h3>{isSelected && <span className="px-2 py-0.5 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded-md text-xs font-bold">✓ {t('선택됨')}</span>}</div><div className="flex flex-col sm:flex-row sm:items-center gap-2">{(module.discountRate || 0) > 0 && <div className="flex items-center gap-1.5"><span className="text-xs font-bold text-red-500 bg-red-50 dark:bg-red-900/20 px-2 py-0.5 rounded-full">{module.discountRate}{t('% 할인')}</span><span className="text-sm text-neutral-400 line-through">{module.originalPrice ? formatCurrency(module.originalPrice) : ''}</span></div>}<span className="font-bold text-lg whitespace-nowrap">{formatCurrency(module.price)}<span className="text-sm text-neutral-500 font-normal">{t('/월')}</span></span></div></div><p className="text-sm text-neutral-500 dark:text-neutral-400">{module.descKey && t(module.descKey) !== module.descKey ? t(module.descKey) : t(module.desc)}</p></div>
      </div>
    })}
    <div className="mt-12 p-6 bg-purple-50/50 dark:bg-purple-900/10 border-2 border-purple-200 dark:border-purple-800/50 rounded-3xl"><h2 className="text-xl font-bold mb-2 flex items-center gap-2 text-purple-900 dark:text-purple-300"><span className="text-2xl">⚡</span>{t('AI 토큰 실시간 낱개 충전')}</h2><p className="text-sm text-purple-600 dark:text-purple-400 mb-6">{t('최소 100개부터 원하는 만큼 자유롭게 충전하세요. 구매 수량이 많아질수록 실시간 할인율이 적용됩니다.')}</p>
      <div className="grid grid-cols-3 gap-3 mb-6">{[1000, 3000, 5000].map(amount => <button key={amount} onClick={() => onAiTokenAmountChange(amount)} className={`py-3 rounded-xl font-bold transition-all border-2 ${aiTokenAmount === amount ? 'border-purple-600 bg-purple-600 text-white shadow-md' : 'border-purple-200 dark:border-purple-800 bg-white dark:bg-neutral-900 text-purple-700 dark:text-purple-300 hover:border-purple-400'}`}>{amount.toLocaleString()} Tokens</button>)}</div>
      <div className="mb-6"><label htmlFor="moduleselectionandtokenpurchase-input-101" className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-2">{t('충전 수량 (최소 100개)')}</label><div className="relative"><input id="moduleselectionandtokenpurchase-input-101" type="number" min="100" value={aiTokenAmount} onChange={event => onAiTokenAmountChange(Number.parseInt(event.target.value, 10) || 0)} onBlur={onAiTokenAmountBlur} className="w-full text-center text-3xl font-black text-purple-900 dark:text-purple-100 bg-white dark:bg-black border-2 border-purple-300 dark:border-purple-700 rounded-2xl py-4 focus:outline-none focus:ring-4 focus:ring-purple-500/20" /><span className="absolute right-6 top-1/2 -translate-y-1/2 font-bold text-purple-400">Tokens</span></div></div>
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-purple-100 dark:border-purple-900/30"><div className="flex justify-between items-center mb-3 text-sm text-neutral-500"><span>{t('총 상품 금액')} ({formatCurrency(pricePerToken)}{t('/개')})</span><span className="line-through">{formatCurrency(aiTokenPrice.originalPrice)}</span></div><div className="flex justify-between items-center mb-4 font-bold text-purple-600"><div className="flex items-center gap-2"><span>{t('실시간 구간 할인')}</span>{aiTokenPrice.discountRate > 0 && <span className="bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 px-2 py-0.5 rounded-full text-xs">{aiTokenPrice.discountRate}% {t('적용')}</span>}</div><span>- {formatCurrency(aiTokenPrice.originalPrice - aiTokenPrice.finalPrice)}</span></div><div className="border-t border-dashed border-purple-200 dark:border-purple-800 pt-4 flex justify-between items-end"><span className="font-bold text-neutral-900 dark:text-white">{t('결제 금액')}</span><span className="text-3xl font-black text-purple-600">{formatCurrency(aiTokenPrice.finalPrice)}</span></div><div className="mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-800 text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed flex items-start gap-1.5"><Info className="w-3.5 h-3.5 text-neutral-400 shrink-0 mt-0.5" /><div><span>{t('구매한 토큰은 5년간 사용할 수 있습니다. 구매 후 7일 이내 사용하지 않았다면 전액, 그 밖에는 남은 토큰 금액의 90%를 환불받을 수 있습니다. 코빌원 안에서만 쓸 수 있고 다른 회사로 양도·현금화할 수 없습니다.')}</span>{' '}<Link href="/refund" target="_blank" className="text-purple-600 dark:text-purple-400 underline hover:text-purple-700 ml-1 inline-block">{t('환불정책 보기')}</Link></div></div></div>
    </div>
  </div>
}
