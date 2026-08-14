import type { Item } from '@/hooks/useItemTable'

export interface ItemTransactionState {
  item: Item | null
  type: 'IN' | 'OUT' | null
  quantity: string
  memo: string
}

export interface ItemOrderState {
  item: Item | null
  quantity: string
  client: string
}
