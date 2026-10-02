import { calculateItemStatus } from '@/lib/inventory/companyItems';
import { parsePackFields, InvalidPackFieldsError } from '@/lib/inventory/packUnit';
import { EDITABLE_ITEM_FIELDS } from './itemUpdate';

export class FieldNotEditableError extends Error {
  readonly status = 400;
  readonly code = 'FIELD_NOT_EDITABLE';
  readonly field: string;
  constructor(field: string) {
    super(`FIELD_NOT_EDITABLE: ${field}`);
    this.name = 'FieldNotEditableError';
    this.field = field;
  }
}

export class InvalidNumberError extends Error {
  readonly status = 400;
  readonly code = 'INVALID_NUMBER';
  readonly field: string;
  constructor(field: string) {
    super(`INVALID_NUMBER: ${field}`);
    this.name = 'InvalidNumberError';
    this.field = field;
  }
}

export { InvalidPackFieldsError };

const NUMERIC_FIELDS = ['quantity', 'price', 'safety_stock', 'max_stock'] as const;

export function validateItemCreate(itemData: Record<string, unknown>) {
  for (const key of Object.keys(itemData)) {
    if (!(EDITABLE_ITEM_FIELDS as readonly string[]).includes(key)) {
      throw new FieldNotEditableError(key);
    }
  }

  for (const field of NUMERIC_FIELDS) {
    if (field in itemData && itemData[field] !== undefined && itemData[field] !== null && itemData[field] !== '') {
      const num = Number(itemData[field]);
      if (isNaN(num) || !Number.isFinite(num) || num < 0) {
        throw new InvalidNumberError(field);
      }
    }
  }

  let packFields: { pack_unit: string; pack_size: number } | null = null;
  if ('pack_unit' in itemData || 'pack_size' in itemData) {
    const packRes = parsePackFields(itemData);
    if (packRes && 'error' in packRes) {
      throw new InvalidPackFieldsError(packRes.error);
    }
    packFields = packRes;
  }

  const quantity = Number(itemData.quantity || 0);
  const safetyStock =
    itemData.safety_stock !== undefined && itemData.safety_stock !== null && itemData.safety_stock !== ''
      ? Number(itemData.safety_stock)
      : 10;

  const serverStatus = calculateItemStatus(quantity, safetyStock);

  return {
    quantity,
    safetyStock,
    serverStatus,
    packFields,
  };
}

export function buildCreatedItemPayload(
  itemData: Record<string, unknown>,
  validated: ReturnType<typeof validateItemCreate>,
  meta: { company_code: string; folder_id: string }
): Record<string, unknown> {
  const payload: Record<string, unknown> = {
    folder_id: meta.folder_id,
    company_code: meta.company_code,
    is_deleted: false,
    quantity: validated.quantity,
    safety_stock: validated.safetyStock,
    status: validated.serverStatus,
  };

  for (const [key, val] of Object.entries(itemData)) {
    if (
      key === 'quantity' ||
      key === 'safety_stock' ||
      key === 'status' ||
      key === 'pack_unit' ||
      key === 'pack_size'
    ) {
      continue;
    }
    payload[key] = val;
  }

  if (validated.packFields) {
    payload.pack_unit = validated.packFields.pack_unit;
    payload.pack_size = validated.packFields.pack_size;
  } else if ('pack_unit' in itemData || 'pack_size' in itemData) {
    payload.pack_unit = null;
    payload.pack_size = null;
  }

  return payload;
}
