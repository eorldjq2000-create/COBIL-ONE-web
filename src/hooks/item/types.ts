export interface Item {
  item_id: string;
  folder_id: string;
  item_name: string;
  sku_code: string;
  quantity: number;
  unit: string;
  safety_stock: number;
  status: string;
  updated_at: any;
  spec?: string;
  location?: string;
  item_type?: string;
  expiration_date?: string;
  target_client?: string;
  max_stock?: number;
  price?: number;
  lot_tracked?: boolean;
  is_food?: boolean;
  lot_assigned_qty?: number;
  lot_counter_mismatch?: boolean;
}
