import { Search } from 'lucide-react'
import type { ClientWarehouse } from './types'

interface ClientsFilterBarProps {
  t: (key: string) => string
  searchTerm: string
  selectedWarehouseFilter: string
  warehouses: ClientWarehouse[]
  onSearchChange: (value: string) => void
  onWarehouseFilterChange: (value: string) => void
}

export function ClientsFilterBar({ t, searchTerm, selectedWarehouseFilter, warehouses, onSearchChange, onWarehouseFilterChange }: ClientsFilterBarProps) {
  return <div className="p-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-col sm:flex-row items-center justify-between gap-4"><div className="relative w-full sm:w-72"><Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-neutral-400" /><input type="text" value={searchTerm} onChange={(event) => onSearchChange(event.target.value)} placeholder={t('거래처명, 연락처, 이메일 검색...')} className="w-full pl-10 pr-4 py-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow" /></div><div className="flex items-center gap-2 w-full sm:w-auto"><span className="text-sm font-medium text-neutral-500 dark:text-neutral-400 shrink-0">{t('창고 필터:')}</span><select value={selectedWarehouseFilter} onChange={(event) => onWarehouseFilterChange(event.target.value)} className="w-full sm:w-auto p-2 bg-neutral-50 dark:bg-neutral-950 border border-neutral-200 dark:border-neutral-800 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 transition-shadow font-medium"><option value="ALL">{t('전체 보기 (모든 창고 거래처)')}</option><option value="SHARED">{t('전체 공용 거래처만')}</option>{warehouses.map((warehouse) => <option key={warehouse.id} value={warehouse.id}>{warehouse.name}</option>)}</select></div></div>
}
