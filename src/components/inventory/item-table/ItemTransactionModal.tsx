import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import type { Item } from '@/hooks/useItemTable'

interface ItemTransactionModalProps {
  item: Item | null
  transactionType: 'IN' | 'OUT' | null
  quantity: string
  memo: string
  t: (key: string) => string
  onQuantityChange: (value: string) => void
  onMemoChange: (value: string) => void
  onClose: () => void
  onSubmit: (item: Item, type: 'IN' | 'OUT', quantity: string, memo: string) => void
}

export function ItemTransactionModal({ item, transactionType, quantity, memo, t, onQuantityChange, onMemoChange, onClose, onSubmit }: ItemTransactionModalProps) {
  if (!item || !transactionType || typeof document === 'undefined') return null
  return createPortal(<div className="fixed inset-0 z-[9999] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in"><div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-xl overflow-hidden animate-in zoom-in-95 border border-neutral-200 dark:border-neutral-800"><div className="p-5 border-b border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-800/30 flex justify-between items-center"><h3 className="text-lg font-bold text-neutral-900 dark:text-white">{transactionType === 'IN' ? '📥 입고 처리' : '📤 출고 처리'}</h3><button onClick={onClose} aria-label={t('닫기')} className="p-1 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg text-neutral-400"><X className="w-5 h-5" /></button></div><div className="p-5 space-y-4"><Field label={t('자재명')}><div className="text-sm font-bold text-neutral-800 dark:text-neutral-250">{item.item_name}</div></Field><Field label={t('수량 *')}><input type="number" placeholder={t('증감할 수량 입력')} value={quantity} onChange={(event) => onQuantityChange(event.target.value)} className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none" /></Field><Field label={t('메모')}><input type="text" placeholder={t('예: 입고처 납품, 테스트 출고 등')} value={memo} onChange={(event) => onMemoChange(event.target.value)} className="w-full p-2.5 bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-xl text-sm focus:outline-none" /></Field></div><div className="p-4 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-200 dark:border-neutral-800 flex gap-3"><button onClick={onClose} className="flex-1 py-2.5 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-bold">{t('취소')}</button><button onClick={() => { onSubmit(item, transactionType, quantity, memo); onClose() }} className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold shadow-lg">{t('처리 완료')}</button></div></div></div>, document.body)
}

function Field({ label, children }: { label: string; children: React.ReactNode }) { return <div><label className="block text-xs font-bold text-neutral-500 mb-1.5">{label}</label>{children}</div> }
