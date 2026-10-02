export interface PackFields {
  pack_unit: string;
  pack_size: number;
}

export function parsePackFields(
  data: Record<string, unknown>
): PackFields | null | { error: string } {
  const hasPackUnit =
    'pack_unit' in data &&
    data.pack_unit !== undefined &&
    data.pack_unit !== null &&
    data.pack_unit !== '';

  const hasPackSize =
    'pack_size' in data &&
    data.pack_size !== undefined &&
    data.pack_size !== null &&
    data.pack_size !== '';

  if (!hasPackUnit && !hasPackSize) {
    return null;
  }

  if (!hasPackUnit || !hasPackSize) {
    return { error: '포장 단위와 입수량은 둘 다 입력하거나 둘 다 비워야 합니다.' };
  }

  const packUnit = typeof data.pack_unit === 'string' ? data.pack_unit.trim() : String(data.pack_unit).trim();
  if (packUnit.length < 1 || packUnit.length > 10) {
    return { error: '포장 단위는 1자 이상 10자 이하여야 합니다.' };
  }

  const packSizeNum = Number(data.pack_size);
  if (!Number.isInteger(packSizeNum) || packSizeNum < 2 || packSizeNum > 100000) {
    return { error: '입수량은 2 이상 100,000 이하의 정수여야 합니다.' };
  }

  return { pack_unit: packUnit, pack_size: packSizeNum };
}

export function formatPackQty(
  qty: number,
  unit?: string | null,
  packSize?: number | null,
  packUnit?: string | null,
  options?: { useGrouping?: boolean }
): string {
  const u = unit && unit.trim() ? unit.trim() : '개';
  const formatNum = (n: number) => (options?.useGrouping ? n.toLocaleString() : String(n));

  const baseText = `${formatNum(qty)}${u}`;

  if (
    typeof packSize !== 'number' ||
    !Number.isInteger(packSize) ||
    packSize < 2 ||
    !packUnit ||
    typeof packUnit !== 'string' ||
    !packUnit.trim()
  ) {
    return baseText;
  }

  const pUnit = packUnit.trim();
  const sign = qty < 0 ? -1 : 1;
  const absQty = Math.abs(qty);
  const boxes = Math.floor(absQty / packSize);
  const remainder = absQty % packSize;

  let packStr = '';
  if (boxes > 0 && remainder > 0) {
    packStr = `${boxes}${pUnit} ${formatNum(remainder)}${u}`;
  } else if (boxes > 0 && remainder === 0) {
    packStr = `${boxes}${pUnit}`;
  } else {
    packStr = `${boxes}${pUnit} ${formatNum(remainder)}${u}`;
  }

  if (sign === -1) {
    packStr = `-${packStr}`;
  }

  return `${baseText} (${packStr})`;
}

export function toBaseQty(count: number, packSize: number): number {
  return count * packSize;
}

export class InvalidPackFieldsError extends Error {
  readonly status = 400;
  readonly code = 'INVALID_PACK_FIELDS';
  constructor(message = '유효하지 않은 포장 단위/입수량입니다.') {
    super(message);
    this.name = 'InvalidPackFieldsError';
  }
}

export function applyPackFieldsUpdate(
  updateData: Record<string, unknown>,
  updatePayload: Record<string, unknown>
): void {
  if ('pack_unit' in updateData || 'pack_size' in updateData) {
    const packRes = parsePackFields(updateData);
    if (packRes && 'error' in packRes) {
      throw new InvalidPackFieldsError(packRes.error);
    }
    if (packRes === null) {
      updatePayload.pack_unit = null;
      updatePayload.pack_size = null;
    } else {
      updatePayload.pack_unit = packRes.pack_unit;
      updatePayload.pack_size = packRes.pack_size;
    }
  }
}
