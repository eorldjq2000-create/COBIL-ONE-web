export interface ClientWarehouse {
  id: string
  name: string
}

export function toggleClientWarehouseSelection(current: string[], warehouseId: string, isSelected: boolean) {
  if (isSelected) return [...current.filter(id => id !== 'ALL'), warehouseId]
  const next = current.filter(id => id !== warehouseId)
  return next.length === 0 ? ['ALL'] : next
}
