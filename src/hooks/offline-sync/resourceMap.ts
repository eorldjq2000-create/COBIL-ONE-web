import type { PendingAction } from "./types";

export interface V2ResourceMapping {
  resource: string;
  createFields: readonly string[];
  updateFields?: readonly string[];
}

export const V2_OFFLINE_RESOURCE_MAP: Record<string, V2ResourceMapping> = {
  JournalEntries: {
    resource: "journal-entries",
    createFields: [
      "posting_date", "description", "source_type", "source_id",
      "reversal_of_id", "idempotency_key", "posted_at", "posted_by",
    ],
  },
  "journal-entries": {
    resource: "journal-entries",
    createFields: [
      "posting_date", "description", "source_type", "source_id",
      "reversal_of_id", "idempotency_key", "posted_at", "posted_by",
    ],
  },
  Items: {
    resource: "items",
    createFields: ["sku", "name", "base_uom_id", "tracking_type"],
    updateFields: ["name", "tracking_type"],
  },
  items: {
    resource: "items",
    createFields: ["sku", "name", "base_uom_id", "tracking_type"],
    updateFields: ["name", "tracking_type"],
  },
  Parties: {
    resource: "parties",
    createFields: ["party_code", "legal_name", "trade_name", "tax_number"],
    updateFields: ["legal_name", "trade_name", "tax_number"],
  },
  parties: {
    resource: "parties",
    createFields: ["party_code", "legal_name", "trade_name", "tax_number"],
    updateFields: ["legal_name", "trade_name", "tax_number"],
  },
  SalesOrders: {
    resource: "sales-orders",
    createFields: [
      "party_id", "contract_id", "order_date", "delivery_due_date",
      "shipping_address", "recipient_name", "currency_code", "exchange_rate",
      "exchange_rate_source", "exchange_rate_date", "supply_amount_krw",
      "tax_amount_krw", "total_amount_krw",
    ],
    updateFields: [
      "party_id", "contract_id", "order_date", "delivery_due_date",
      "shipping_address", "recipient_name", "currency_code", "exchange_rate",
      "exchange_rate_source", "exchange_rate_date",
    ],
  },
  "sales-orders": {
    resource: "sales-orders",
    createFields: [
      "party_id", "contract_id", "order_date", "delivery_due_date",
      "shipping_address", "recipient_name", "currency_code", "exchange_rate",
      "exchange_rate_source", "exchange_rate_date", "supply_amount_krw",
      "tax_amount_krw", "total_amount_krw",
    ],
    updateFields: [
      "party_id", "contract_id", "order_date", "delivery_due_date",
      "shipping_address", "recipient_name", "currency_code", "exchange_rate",
      "exchange_rate_source", "exchange_rate_date",
    ],
  },
  PurchaseOrders: {
    resource: "purchase-orders",
    createFields: [
      "supplier_id", "order_date", "expected_receipt_date", "warehouse_id",
      "currency_code", "exchange_rate", "supply_amount_krw",
      "tax_amount_krw", "total_amount_krw",
    ],
    updateFields: [
      "supplier_id", "order_date", "expected_receipt_date", "warehouse_id",
      "currency_code", "exchange_rate",
    ],
  },
  "purchase-orders": {
    resource: "purchase-orders",
    createFields: [
      "supplier_id", "order_date", "expected_receipt_date", "warehouse_id",
      "currency_code", "exchange_rate", "supply_amount_krw",
      "tax_amount_krw", "total_amount_krw",
    ],
    updateFields: [
      "supplier_id", "order_date", "expected_receipt_date", "warehouse_id",
      "currency_code", "exchange_rate",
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

export function isReadOnlyResource(collectionOrResource: string): boolean {
  return !V2_OFFLINE_RESOURCE_MAP[collectionOrResource];
}

const SYSTEM_METADATA_KEYS = new Set([
  "id", "docId", "timestamp", "app_version", "migrated_from_v1",
  "row_version", "idempotency_key", "offline_files", "company_code",
  "companyId", "branchId", "authUserId", "_flushedAt", "conflict",
  "conflictError", "resource", "retryCount", "requiresManualReview",
  "app_schema_version", "fileUploads",
]);

export function filterAllowedFields(
  data: any,
  allowedKeys: readonly string[],
  options?: { strict?: boolean }
): Record<string, any> {
  const result: Record<string, any> = {};
  if (!data || typeof data !== "object") return result;

  const allowedSet = new Set(allowedKeys);
  const unallowedKeys: string[] = [];

  for (const k of Object.keys(data)) {
    if (allowedSet.has(k)) {
      result[k] = data[k];
    } else if (!SYSTEM_METADATA_KEYS.has(k)) {
      unallowedKeys.push(k);
    }
  }

  if (options?.strict && unallowedKeys.length > 0) {
    const err: any = new Error(
      `UNSUPPORTED_FIELDS: Fields [${unallowedKeys.join(", ")}] are not supported for this resource`
    );
    err.code = "UNSUPPORTED_FIELDS";
    throw err;
  }

  return result;
}
