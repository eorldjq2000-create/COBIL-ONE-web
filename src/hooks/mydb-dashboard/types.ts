export interface Item {
  item_id: string;
  list_id: string;
  folder_id: string;
  item_name: string;
  sku_code: string;
  quantity: number;
  unit: string;
  safety_stock: number;
  status: string;
  updated_at?: string | number | { seconds?: number; toDate?: () => Date } | null;
  expiration_date?: string;
  max_stock?: number;
  spec?: string;
  location?: string;
  item_type?: string;
  category?: string;
  price?: number;
  is_deleted?: boolean;
  _diffDays?: number;
}

export interface InventoryList {
  list_id: string;
  list_name: string;
  branch_id?: string;
}

export type DashboardTabType = "ai" | "calendar" | "inventory" | "custom";

export type InventorySortColumn =
  | "item_name"
  | "sku_code"
  | "status"
  | "quantity"
  | "safety_stock"
  | "list_name";
