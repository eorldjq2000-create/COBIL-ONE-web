/**
 * Helper to determine if an item is serial-managed and calculate warranty dates.
 */

export function isSerialItem(item: any): boolean {
  if (!item || typeof item !== 'object') return false;
  return (
    item.serial_tracking === true ||
    item.is_serial_managed === true ||
    item.serial_managed === true
  );
}

export async function isSerialItemInTx(
  transaction: any,
  itemRef: any,
  itemData: any
): Promise<boolean> {
  if (isSerialItem(itemData)) return true;
  if (!itemRef) return false;
  const snap = await transaction.get(itemRef.collection('Serials').limit(1));
  return Boolean(snap && !snap.empty);
}

export function computeWarrantyUntil(
  baseDate: string | Date | undefined,
  warrantyMonths?: number | string | null
): string | null {
  if (!warrantyMonths) return null;
  const months = typeof warrantyMonths === 'string' ? parseInt(warrantyMonths, 10) : warrantyMonths;
  if (!Number.isFinite(months) || months <= 0) return null;

  const d = baseDate ? new Date(baseDate) : new Date();
  if (isNaN(d.getTime())) return null;

  d.setMonth(d.getMonth() + months);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}
