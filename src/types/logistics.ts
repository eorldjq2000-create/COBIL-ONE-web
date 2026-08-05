export interface ShipmentItem {
  item_id: string;
  item_name: string;
  qty: number;
  unit_price: number;
  total_price: number;
}

export interface ShipmentOrder {
  id?: string;
  company_code: string;
  sales_order_id: string;
  client_name: string;
  branch_id: string;
  items: ShipmentItem[];
  total_amount: number;
  status: 'PENDING' | 'SHIPPED' | 'RECEIVED' | 'CANCELLED';
  tracking_number?: string;
  shipped_at?: any;
  created_at?: any;
  created_by?: string;
}

export interface ReceivingOrder {
  id?: string;
  company_code: string;
  shipment_id: string;
  sales_order_id: string;
  client_name: string;
  branch_id: string;
  target_warehouse_id: string;
  items: ShipmentItem[];
  total_amount: number;
  status: 'IN_INSPECTION' | 'COMPLETED' | 'REJECTED';
  received_at?: any;
  created_at?: any;
  created_by?: string;
}
