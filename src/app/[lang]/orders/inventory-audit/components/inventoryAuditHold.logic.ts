export interface HoldAuditableItem {
  qc_hold_qty?: number | null;
  [key: string]: unknown;
}

export function needsHoldInput(item: HoldAuditableItem | null | undefined): boolean {
  if (!item) return false;
  const hold = Number(item.qc_hold_qty);
  return Number.isFinite(hold) && hold > 0;
}

export function validateHold(physical: number, hold: unknown): boolean {
  if (typeof physical !== 'number' || !Number.isFinite(physical) || physical < 0) {
    return false;
  }
  if (typeof hold !== 'number' || !Number.isInteger(hold) || !Number.isFinite(hold)) {
    return false;
  }
  return hold >= 0 && hold <= physical;
}

export function holdWarning(
  item: HoldAuditableItem | null | undefined,
  physical: number,
  hold?: number | null
): string | null {
  if (hold !== undefined && hold !== null) {
    return null;
  }
  if (!item) return null;
  const currentHold = Number(item.qc_hold_qty);
  if (!Number.isFinite(currentHold) || currentHold <= 0) {
    return null;
  }
  if (typeof physical === 'number' && Number.isFinite(physical) && physical < currentHold) {
    return '보류량이 실사 수량으로 줄어듭니다';
  }
  return null;
}
