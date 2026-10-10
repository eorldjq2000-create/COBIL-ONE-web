export interface InstructLineInput {
  item_key: string;
  qty: number;
  lots?: Array<{ lot_id: string; qty: number }>;
  inventory_item_id?: string;
}

export function buildInstructSavedLines(
  lines: InstructLineInput[],
  itemDocIds: Map<string, string>
): Array<Record<string, unknown>> {
  return lines.map((l) => {
    const key = String(l.item_key ?? '').trim();
    if (Array.isArray(l.lots) && l.lots.length > 0) {
      const invItemId = itemDocIds.get(key) || l.inventory_item_id;
      const res: Record<string, unknown> = {
        item_key: key,
        qty: l.qty,
        lots: l.lots.map((lot) => ({ lot_id: lot.lot_id, qty: lot.qty })),
      };
      if (invItemId) {
        res.inventory_item_id = invItemId;
      }
      return res;
    }
    return {
      item_key: key,
      qty: l.qty,
    };
  });
}
