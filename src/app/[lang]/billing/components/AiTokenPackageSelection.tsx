import type { AiTokenPackage } from './packageData'

interface AiTokenPackageSelectionProps {
  packages: AiTokenPackage[]
  selectedPackageId: string | null
  onSelectPackage: (packageId: string | null) => void
  formatCurrency: (value: number) => string
  t: (key: string) => string
}

export function AiTokenPackageSelection({ packages, selectedPackageId, onSelectPackage, formatCurrency, t }: AiTokenPackageSelectionProps) {
  return <div className="mt-12"><h2 className="text-xl font-bold mb-4 flex items-center gap-2"><span className="text-2xl">⚡</span>{t('AI 토큰 추가 충전 (일회성 단건 결제)')}</h2><div className="space-y-4">{packages.map(packageOption => {
    const isSelected = selectedPackageId === packageOption.id
    return <div key={packageOption.id} onClick={() => onSelectPackage(isSelected ? null : packageOption.id)} className={`p-5 border-2 rounded-2xl transition-all flex items-start gap-4 cursor-pointer hover:border-purple-400 ${isSelected ? 'border-purple-600 bg-purple-50/50 dark:bg-purple-900/10 shadow-sm' : 'border-neutral-200 dark:border-neutral-800'}`}><div className={`mt-1 w-6 h-6 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${isSelected ? 'bg-purple-600 border-purple-600 text-white shadow-sm' : 'border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900'}`}>{isSelected && <div className="w-2.5 h-2.5 bg-white rounded-full" />}</div><div className="flex-1"><div className="flex flex-col sm:flex-row sm:justify-between sm:items-center mb-1 gap-2"><h3 className="font-bold text-lg">{t(packageOption.name)}</h3><div className="flex flex-col sm:flex-row sm:items-center gap-2">{(packageOption.discountRate || 0) > 0 && <div className="flex items-center gap-1.5"><span className="text-xs font-bold text-red-500 bg-red-50 dark:bg-red-900/20 px-2 py-0.5 rounded-full">{packageOption.discountRate}{t('% 할인')}</span><span className="text-sm text-neutral-400 line-through">{packageOption.originalPrice ? formatCurrency(packageOption.originalPrice) : ''}</span></div>}<span className="font-bold text-lg whitespace-nowrap text-purple-600">{formatCurrency(packageOption.price)}</span></div></div><p className="text-sm text-neutral-500 dark:text-neutral-400">{t(packageOption.desc)}</p></div></div>
  })}</div></div>
}
