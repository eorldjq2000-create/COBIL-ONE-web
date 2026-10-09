/**
 * EDI Order Lines Linker
 * Pure function: Links incoming EDI 850 order lines with internal item mappings.
 */

export type MatchStatus = 'OK' | 'UNMAPPED' | 'INACTIVE';

export interface EdiOrderLine {
  line_no: number;
  partner_sku: string;
  qty: number;
  uom: string;
  unit_price: number;
  item_id?: string | null;
  match?: MatchStatus;
  [key: string]: unknown;
}

export interface EdiItemMapEntry {
  partner_sku: string;
  item_id: string;
  sku_code?: string;
  uom?: string;
  active?: boolean;
}

export interface LinkedOrderLine extends EdiOrderLine {
  item_id: string | null;
  match: MatchStatus;
  sku_code?: string | null;
}

export type ItemMapContainer =
  | Map<string, EdiItemMapEntry>
  | Record<string, EdiItemMapEntry>
  | EdiItemMapEntry[];

export type ItemsContainer =
  | Set<string>
  | Map<string, unknown>
  | Record<string, unknown>
  | Array<{ id: string } | string>;

function normalizeItemMap(itemMap: ItemMapContainer): Map<string, EdiItemMapEntry> {
  if (itemMap instanceof Map) {
    return itemMap;
  }
  const result = new Map<string, EdiItemMapEntry>();
  if (Array.isArray(itemMap)) {
    for (const entry of itemMap) {
      if (entry && entry.partner_sku) {
        result.set(entry.partner_sku, entry);
      }
    }
  } else if (itemMap && typeof itemMap === 'object') {
    for (const [key, entry] of Object.entries(itemMap)) {
      if (entry) {
        result.set(entry.partner_sku ?? key, entry);
      }
    }
  }
  return result;
}

function checkItemExists(items: ItemsContainer, itemId: string): boolean {
  if (!itemId) return false;
  if (items instanceof Set) {
    return items.has(itemId);
  }
  if (items instanceof Map) {
    return items.has(itemId);
  }
  if (Array.isArray(items)) {
    for (const item of items) {
      if (typeof item === 'string') {
        if (item === itemId) return true;
      } else if (item && item.id === itemId) {
        return true;
      }
    }
    return false;
  }
  if (items && typeof items === 'object') {
    return Object.prototype.hasOwnProperty.call(items, itemId);
  }
  return false;
}

export function linkLines(
  orderLines: EdiOrderLine[],
  itemMap: ItemMapContainer,
  items: ItemsContainer
): LinkedOrderLine[] {
  const map = normalizeItemMap(itemMap);

  return orderLines.map((line) => {
    const entry = map.get(line.partner_sku);

    if (!entry) {
      return {
        ...line,
        item_id: null,
        match: 'UNMAPPED',
        sku_code: null,
      };
    }

    if (entry.active === false) {
      return {
        ...line,
        item_id: null,
        match: 'INACTIVE',
        sku_code: entry.sku_code ?? null,
      };
    }

    const itemExists = checkItemExists(items, entry.item_id);
    if (!itemExists) {
      return {
        ...line,
        item_id: null,
        match: 'UNMAPPED',
        sku_code: null,
      };
    }

    return {
      ...line,
      item_id: entry.item_id,
      match: 'OK',
      sku_code: entry.sku_code ?? null,
    };
  });
}
