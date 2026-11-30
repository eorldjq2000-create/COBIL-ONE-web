export type MovementType =
  | 'RECEIPT'
  | 'ISSUE'
  | 'TRANSFER'
  | 'ADJUSTMENT'
  | 'COUNT_DIFF';

export interface ReceiptLineInput {
  purchase_order_line_id?: string | null;
  item_id: string;
  location_id: string;
  received_quantity: number;
  accepted_quantity: number;
  rejected_quantity: number;
  rejection_reason?: string | null;
  lot_no?: string | null;
  lot_id?: string | null;
  manufactured_on?: string | null;
  expires_on?: string | null;
  serial_numbers?: string[] | null;
  unit_price?: number;
}

export interface StockReceiptInput {
  item_id?: string;
  to_location_id?: string;
  quantity?: number;
  unit_price?: number;
  purchase_order_id?: string | null;
  movement_date?: string | null;
  lines?: ReceiptLineInput[];
}

export interface StockReceiptResult {
  receipt_id: string;
  document_no: string;
  status: string;
  item_id?: string;
  to_location_id?: string;
  quantity?: string;
  raw_quantity?: string;
  journal_entry?: unknown;
  lines: Array<{
    id: string;
    item_id: string;
    location_id: string;
    accepted_quantity: number;
    rejected_quantity: number;
    stock_movement_id?: string;
  }>;
}

export interface StockMovementInput {
  item_id: string;
  from_location_id?: string | null;
  to_location_id?: string | null;
  quantity: number;
  unit_price?: number;
  movement_date?: string;
  movement_type: MovementType;
  source_type: string;
  source_id?: string;
  lot_id?: string | null;
  serial_id?: string | null;
  notes?: string;
}

export interface StockMovementResult {
  id: string;
  movement_no: string;
  item_id: string;
  from_location_id: string | null;
  to_location_id: string | null;
  quantity: number;
  raw_quantity?: string;
  status: string;
}

export interface CountLineInput {
  item_id: string;
  location_id: string;
  lot_id?: string | null;
  counted_quantity: number;
}

export interface CountLinesSaveInput {
  lines: CountLineInput[];
}

export interface CountSubmitResult {
  count_id: string;
  document_no: string;
  status: 'COUNTING';
  total_lines: number;
  total_system_qty: number;
  total_counted_qty: number;
}

export interface CountPostInput {
  approval_instance_id?: string | null;
  idempotency_key?: string | null;
}

export interface CountPostResult {
  count_id: string;
  status: 'POSTED';
  adjustments_count: number;
  movements: string[];
}

export interface MasterActionInput {
  action:
    | 'DEACTIVATE_ITEM'
    | 'DEACTIVATE_PARTY'
    | 'CHECK_UOM_CONVERSION'
    | 'BATCH_UPDATE_LOCATIONS';
  item_id?: string;
  party_id?: string;
  uom_conversion?: {
    from_uom_id: string;
    to_uom_id: string;
    quantity: number;
  };
  locations?: Array<{
    id: string;
    name?: string;
    location_type?: string;
  }>;
}

export interface MasterActionResult {
  action: string;
  success: boolean;
  data?: Record<string, unknown>;
}

export interface InventorySummaryQuery {
  warehouse_id?: string;
  item_id?: string;
  type?: 'warehouse' | 'shorts' | 'serials';
}

export interface InventorySummaryResult {
  company_id: string;
  warehouse_summary?: Array<{
    warehouse_id: string;
    warehouse_name: string;
    total_items: number;
    total_on_hand: number;
  }>;
  shorts?: Array<{
    item_id: string;
    sku: string;
    name: string;
    warehouse_id: string;
    on_hand: number;
    safety_stock_qty: number;
    shortage_qty: number;
  }>;
  serials?: Array<{
    serial_id: string;
    serial_no: string;
    item_id: string;
    item_name: string;
    status: string;
    location_id: string | null;
    lot_no: string | null;
  }>;
}
