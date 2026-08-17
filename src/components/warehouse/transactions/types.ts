export type TransactionFilterType = 'ALL' | 'IN' | 'OUT' | 'PRODUCTION'

export interface WarehouseListOption {
  list_id: string
  list_name: string
}

export function formatKstTimestamp(
  timestamp: string | number | { seconds?: number; toDate?: () => Date } | null | undefined
) {
  if (!timestamp) return '-'
  try {
    const date = typeof timestamp === 'object' && timestamp !== null && 'toDate' in timestamp && typeof timestamp.toDate === 'function'
      ? timestamp.toDate()
      : new Date(timestamp as string | number)
    const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000)
    return `${kst.getFullYear()}-${String(kst.getMonth() + 1).padStart(2, '0')}-${String(kst.getDate()).padStart(2, '0')} ${String(kst.getHours()).padStart(2, '0')}:${String(kst.getMinutes()).padStart(2, '0')}`
  } catch {
    return '-'
  }
}
