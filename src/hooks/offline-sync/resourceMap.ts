import { PendingAction } from "./types";

export interface V2ResourceMapping {
  resource: string;
  createFields: readonly string[];
  updateFields?: readonly string[];
}

export const V2_OFFLINE_RESOURCE_MAP: Record<string, V2ResourceMapping> = {
  JournalEntries: {
    resource: 'journal-entries',
    createFields: [
      'posting_date', 'description', 'source_type', 'source_id',
      'reversal_of_id', 'idempotency_key', 'posted_at', 'posted_by',
    ],
  },
  'journal-entries': {
    resource: 'journal-entries',
    createFields: [
      'posting_date', 'description', 'source_type', 'source_id',
      'reversal_of_id', 'idempotency_key', 'posted_at', 'posted_by',
    ],
  },
  Items: {
    resource: 'items',
    createFields: ['sku', 'name', 'base_uom_id', 'tracking_type'],
    updateFields: ['name', 'tracking_type'],
  },
  items: {
    resource: 'items',
    createFields: ['sku', 'name', 'base_uom_id', 'tracking_type'],
    updateFields: ['name', 'tracking_type'],
  },
  Parties: {
    resource: 'parties',
    createFields: ['party_code', 'legal_name', 'trade_name', 'tax_number'],
    updateFields: ['legal_name', 'trade_name', 'tax_number'],
  },
  parties: {
    resource: 'parties',
    createFields: ['party_code', 'legal_name', 'trade_name', 'tax_number'],
    updateFields: ['legal_name', 'trade_name', 'tax_number'],
  },
  SalesOrders: {
    resource: 'sales-orders',
    createFields: [
      'party_id', 'contract_id', 'order_date', 'delivery_due_date',
      'shipping_address', 'recipient_name', 'currency_code', 'exchange_rate',
      'exchange_rate_source', 'exchange_rate_date', 'supply_amount_krw',
      'tax_amount_krw', 'total_amount_krw',
    ],
    updateFields: [
      'party_id', 'contract_id', 'order_date', 'delivery_due_date',
      'shipping_address', 'recipient_name', 'currency_code', 'exchange_rate',
      'exchange_rate_source', 'exchange_rate_date',
    ],
  },
  'sales-orders': {
    resource: 'sales-orders',
    createFields: [
      'party_id', 'contract_id', 'order_date', 'delivery_due_date',
      'shipping_address', 'recipient_name', 'currency_code', 'exchange_rate',
      'exchange_rate_source', 'exchange_rate_date', 'supply_amount_krw',
      'tax_amount_krw', 'total_amount_krw',
    ],
    updateFields: [
      'party_id', 'contract_id', 'order_date', 'delivery_due_date',
      'shipping_address', 'recipient_name', 'currency_code', 'exchange_rate',
      'exchange_rate_source', 'exchange_rate_date',
    ],
  },
  PurchaseOrders: {
    resource: 'purchase-orders',
    createFields: [
      'supplier_id', 'order_date', 'expected_receipt_date', 'warehouse_id',
      'currency_code', 'exchange_rate', 'supply_amount_krw',
      'tax_amount_krw', 'total_amount_krw',
    ],
    updateFields: [
      'supplier_id', 'order_date', 'expected_receipt_date', 'warehouse_id',
      'currency_code', 'exchange_rate',
    ],
  },
  'purchase-orders': {
    resource: 'purchase-orders',
    createFields: [
      'supplier_id', 'order_date', 'expected_receipt_date', 'warehouse_id',
      'currency_code', 'exchange_rate', 'supply_amount_krw',
      'tax_amount_krw', 'total_amount_krw',
    ],
    updateFields: [
      'supplier_id', 'order_date', 'expected_receipt_date', 'warehouse_id',
      'currency_code', 'exchange_rate',
    ],
  },
};

export function resolveResourceMapping(action: PendingAction): V2ResourceMapping | null {
  const key = action.resource || action.collectionName;
  return V2_OFFLINE_RESOURCE_MAP[key] ?? null;
}

export function resolveResourceName(collectionName: string, customResource?: string): string | null {
  const key = customResource || collectionName;
  const mapped = V2_OFFLINE_RESOURCE_MAP[key];
  return mapped ? mapped.resource : null;
}

export function filterAllowedFields(data: any, allowedKeys: readonly string[]): Record<string, any> {
  const result: Record<string, any> = {};
  if (!data || typeof data !== 'object') return result;
  for (const k of allowedKeys) {
    if (data[k] !== undefined) {
      result[k] = data[k];
    }
  }
  return result;
}
