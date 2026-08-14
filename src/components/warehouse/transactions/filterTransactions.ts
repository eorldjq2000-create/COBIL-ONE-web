import type { TransactionFilterType } from './types'

export interface WarehouseTransaction {
  list_id?: string
  warehouse_id?: string
  warehouse_name?: string
  date?: string
  created_at?: { toDate?: () => Date; toMillis?: () => number } | Date | string | number
  sub_type?: string
  note?: string
  type?: string
  item_name?: string
  target?: string
  user_name?: string
}

interface TransactionFilters {
  selectedListId: string
  showTodayOnly: boolean
  filterType: TransactionFilterType
  searchQuery: string
  sortDirection: 'asc' | 'desc'
}

export function filterTransactions<T extends WarehouseTransaction>(transactions: T[], filters: TransactionFilters) {
  const query = filters.searchQuery.toLowerCase()
  return transactions.filter((transaction) => {
    if (filters.selectedListId !== 'all' && transaction.list_id !== filters.selectedListId && transaction.warehouse_id !== filters.selectedListId) return false
    if (filters.showTodayOnly && getKstDate(transaction) !== getKstToday()) return false
    const isProduction = transaction.sub_type === '생산출고' || transaction.sub_type === '생산입고' || transaction.note?.includes('생산')
    if (filters.filterType === 'IN' && (transaction.type !== 'IN' || isProduction)) return false
    if (filters.filterType === 'OUT' && (transaction.type !== 'OUT' || isProduction)) return false
    if (filters.filterType === 'PRODUCTION' && !isProduction) return false
    return [transaction.item_name, transaction.target, transaction.user_name, transaction.warehouse_name].some((value) => value?.toLowerCase().includes(query))
  }).sort((left, right) => {
    const leftTime = getTimestampMillis(left.created_at)
    const rightTime = getTimestampMillis(right.created_at)
    return filters.sortDirection === 'desc' ? rightTime - leftTime : leftTime - rightTime
  })
}

function getKstToday() { return getKstDateFromDate(new Date()) }
function getKstDate(transaction: WarehouseTransaction) { if (transaction.date) return transaction.date; const date = toDate(transaction.created_at); return date ? getKstDateFromDate(date) : null }
function getKstDateFromDate(date: Date) { const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000); return kst.toISOString().slice(0, 10) }
function getTimestampMillis(timestamp: WarehouseTransaction['created_at']) { if (timestamp && typeof timestamp === 'object' && 'toMillis' in timestamp && typeof timestamp.toMillis === 'function') return timestamp.toMillis(); return toDate(timestamp)?.getTime() || 0 }
function toDate(value: WarehouseTransaction['created_at']) { if (!value) return null; if (value instanceof Date) return value; if (typeof value === 'object' && 'toDate' in value && typeof value.toDate === 'function') return value.toDate(); if (typeof value !== 'string' && typeof value !== 'number') return null; const date = new Date(value); return Number.isNaN(date.getTime()) ? null : date }
