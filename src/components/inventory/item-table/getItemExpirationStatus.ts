import type { Item } from '@/hooks/useItemTable'

export function getItemDisplayStatus(item: Item) {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const isExpired = Boolean(item.expiration_date && new Date(item.expiration_date) < today)
  const isExpiring = Boolean(item.expiration_date && !isExpired && Math.ceil((new Date(item.expiration_date).getTime() - today.getTime()) / 86_400_000) <= 30)
  return isExpired ? '만료됨' : isExpiring ? '임박' : item.status || '정상'
}

export function getExpirationDays(expirationDate: string | undefined) {
  if (!expirationDate) return null
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return Math.ceil((new Date(expirationDate).getTime() - today.getTime()) / 86_400_000)
}
