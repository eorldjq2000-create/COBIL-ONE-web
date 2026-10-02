import { FolderClosed, Plus, Printer, Search } from 'lucide-react'

interface ItemTableControlsProps {
  canAddItem: boolean
  onAddItem: () => void
  onMoveSelected: () => void
  onPrintSelected: () => void
  onPrintLabels?: () => void
  onSearchChange: (query: string) => void
  searchQuery: string
  selectedCount: number
  t: (key: string) => string
}

export function ItemTableControls({
  canAddItem,
  onAddItem,
  onMoveSelected,
  onPrintSelected,
  onPrintLabels,
  onSearchChange,
  searchQuery,
  selectedCount,
  t,
}: ItemTableControlsProps) {
  return (
    <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-white dark:bg-neutral-900 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <div className="relative w-full sm:max-w-xs">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
        <input
          type="text"
          placeholder={t('자재명, 바코드(SKU) 검색...')}
          value={searchQuery}
          onChange={(event) => onSearchChange(event.target.value)}
          className="w-full pl-9 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/50 text-neutral-850 dark:text-white"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
        {selectedCount > 0 && (
          <>
            <span className="text-xs font-bold text-blue-600 dark:text-blue-400 px-2.5 py-1.5 bg-blue-50 dark:bg-blue-900/30 rounded-xl shadow-inner">
              {selectedCount}{t('개 선택됨')}
            </span>
            <button
              onClick={onPrintSelected}
              className="px-3.5 py-2 border border-blue-200 text-blue-600 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />{t('바코드 인쇄')}
            </button>
            {onPrintLabels && (
              <button
                onClick={onPrintLabels}
                className="px-3.5 py-2 border border-emerald-200 text-emerald-600 hover:bg-emerald-50 dark:border-emerald-800 dark:text-emerald-400 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4" />{t('라벨 인쇄')}
              </button>
            )}
            <button
              onClick={onMoveSelected}
              className="px-3.5 py-2 border border-blue-200 text-blue-600 hover:bg-blue-50 dark:border-blue-800 dark:text-blue-400 rounded-xl text-xs font-bold transition-all shadow-sm flex items-center gap-1.5"
            >
              <FolderClosed className="w-4 h-4" />{t('이동')}
            </button>
          </>
        )}
        <button
          onClick={onAddItem}
          disabled={!canAddItem}
          className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-xl text-xs font-extrabold transition-all shadow-md shadow-blue-500/20 flex items-center gap-1.5 ml-auto"
        >
          <Plus className="w-4.5 h-4.5" />{t('자재 직접 등록')}
        </button>
      </div>
    </div>
  )
}
