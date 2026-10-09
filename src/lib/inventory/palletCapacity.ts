/**
 * palletCapacity.ts
 * 창고 파렛트 용량 계산 순수 함수
 */

export function palletsFor(
  qty: number | undefined | null,
  unitsPerPallet: number | undefined | null
): number | null {
  if (
    unitsPerPallet === undefined ||
    unitsPerPallet === null ||
    typeof unitsPerPallet !== 'number' ||
    Number.isNaN(unitsPerPallet) ||
    unitsPerPallet < 1 ||
    !Number.isInteger(unitsPerPallet)
  ) {
    return null;
  }
  const numericQty = typeof qty === 'number' && !Number.isNaN(qty) ? qty : 0;
  if (numericQty <= 0) {
    return 0;
  }
  return Math.ceil(numericQty / unitsPerPallet);
}

export interface PalletItem {
  quantity?: number | null;
  units_per_pallet?: number | null;
  is_deleted?: boolean;
}

export interface WarehousePalletSummary {
  usedPallets: number;
  missingCount: number;
}

export function summarizeWarehouse(
  items: PalletItem[] | undefined | null
): WarehousePalletSummary {
  if (!items || !Array.isArray(items)) {
    return { usedPallets: 0, missingCount: 0 };
  }
  let usedPallets = 0;
  let missingCount = 0;

  for (const item of items) {
    if (item.is_deleted === true) continue;
    const pallets = palletsFor(item.quantity, item.units_per_pallet);
    if (pallets === null) {
      missingCount += 1;
    } else {
      usedPallets += pallets;
    }
  }

  return { usedPallets, missingCount };
}

export interface WouldExceedParams {
  capacity?: number | null;
  used: number;
  incoming: number;
}

export function wouldExceed({ capacity, used, incoming }: WouldExceedParams): boolean {
  if (capacity === undefined || capacity === null || capacity <= 0) {
    return false;
  }
  return (used + incoming) > capacity;
}
