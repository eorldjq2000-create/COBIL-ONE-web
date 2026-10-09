export interface ProductionOrderItem {
  raw_material_id: string | null;
  raw_material_name: string;
  required_quantity: number;
  sku_code: string | null;
}

export interface BomMaterialsToItemsResult {
  items: ProductionOrderItem[];
  invalid: string[];
}

export function bomMaterialsToItems(materials: any[]): BomMaterialsToItemsResult {
  if (!Array.isArray(materials) || materials.length === 0) {
    return { items: [], invalid: [] };
  }

  const items: ProductionOrderItem[] = [];
  const invalid: string[] = [];

  for (const m of materials) {
    const rawName = m?.name ?? m?.raw_material_name ?? m?.itemName ?? '';
    const name = String(rawName || '').trim();
    const displayName = name || '알 수 없는 자재';

    const rawQty = m?.qty ?? m?.required_quantity ?? m?.quantity;
    const numQty = typeof rawQty === 'string' && rawQty.trim() !== '' ? Number(rawQty) : Number(rawQty);

    if (
      typeof numQty !== 'number' ||
      Number.isNaN(numQty) ||
      !Number.isInteger(numQty) ||
      numQty <= 0
    ) {
      invalid.push(displayName);
      continue;
    }

    const sku = m?.sku_code ? String(m.sku_code).trim() : null;
    const rawId = m?.raw_material_id ? String(m.raw_material_id).trim() : null;

    items.push({
      raw_material_id: sku || rawId || null,
      raw_material_name: displayName,
      required_quantity: numQty,
      sku_code: sku,
    });
  }

  return { items, invalid };
}

export interface BuildProductionOrderParams {
  idempotencyKey: string;
  bomId: string;
  productName: string;
  branchId: string;
  quantity: number;
  dueDate: string;
  items?: Array<{
    raw_material_id?: string | null;
    raw_material_name: string;
    required_quantity: number;
    sku_code?: string | null;
  }>;
}

export interface ProductionOrderPayloadResult {
  idempotency_key: string;
  product_id: string;
  product_name: string;
  branch_id: string;
  quantity: number;
  due_date: string;
  bom_items: Array<{
    raw_material_id: string;
    raw_material_name: string;
    required_quantity: number;
  }>;
}

export function buildProductionOrderPayload(params: BuildProductionOrderParams): ProductionOrderPayloadResult {
  const { idempotencyKey, bomId, productName, branchId, quantity, dueDate, items } = params;

  if (typeof quantity !== 'number' || Number.isNaN(quantity) || !Number.isInteger(quantity) || quantity <= 0) {
    throw new Error('생산 수량은 1 이상의 정수여야 합니다.');
  }

  if (typeof dueDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
    throw new Error('납기일은 YYYY-MM-DD 형식이어야 합니다.');
  }

  const bomItems = (items || []).map((it) => ({
    raw_material_id: (it.raw_material_id || it.sku_code || '').trim(),
    raw_material_name: it.raw_material_name,
    required_quantity: it.required_quantity,
  }));

  return {
    idempotency_key: idempotencyKey,
    product_id: bomId,
    product_name: productName,
    branch_id: branchId,
    quantity,
    due_date: dueDate,
    bom_items: bomItems,
  };
}
