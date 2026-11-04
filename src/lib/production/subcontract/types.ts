export type SubcontractOrderStatus =
  | 'DRAFT'
  | 'ISSUED'
  | 'PARTIAL_RECEIVED'
  | 'RECEIVED'
  | 'SETTLED'
  | 'CANCELLED';

export interface SubcontractMaterial {
  item_id: string;
  item_name: string;
  sku_code: string;
  qty_per_unit: number;
  issued_qty: number;
  consumed_qty: number;
  loss_qty: number;
}

export interface SubcontractOrder {
  id: string;
  no: string;
  subcontractor_id: string;
  subcontractor_name: string;
  warehouse_id: string;
  source_warehouse_id: string;
  dest_warehouse_id?: string;
  production_order_id?: string | null;
  process_name: string;
  item_id: string;
  item_name: string;
  sku_code: string;
  qty: number;
  received_qty: number;
  defect_qty: number;
  unit_price: number;
  total_price: number;
  settled_amount: number;
  materials: SubcontractMaterial[];
  status: SubcontractOrderStatus;
  due_date: string;
  branch_uid?: string;
  created_at: any;
  created_by: string;
  updated_at?: any;
  settled_at?: any;
  settled_by?: string;
  payable_id?: string;
  journal_id?: string;
}

export interface SubcontractReceipt {
  id: string;
  order_id: string;
  received_qty: number;
  defect_qty: number;
  loss_by_material: Record<string, number>;
  inspection_id?: string | null;
  received_at: string;
  created_by: string;
  branch_uid?: string;
}

export interface SubcontractorBalance {
  subcontractor_id: string;
  warehouse_id: string;
  materials: Array<{
    item_id: string;
    item_name: string;
    sku_code: string;
    quantity: number;
  }>;
  total_material_qty: number;
  unsettled_amount: number;
  pending_orders_count: number;
}
