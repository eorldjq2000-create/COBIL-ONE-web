import { Firestore } from 'firebase-admin/firestore';

export interface RawMaterialItem {
  name?: string;
  raw_material_name?: string;
  item_name?: string;
  required_qty?: number;
  required_quantity?: number;
  qty?: number;
  unit?: string;
  sku_code?: string;
  raw_material_id?: string;
}

export interface ProductionOrderData {
  product_name?: string;
  item_name?: string;
  order_no?: string;
  target_qty?: number;
  planned_qty?: number;
  quantity?: number;
  warehouse_id?: string;
  warehouse_name?: string;
  unit?: string;
  required_materials?: RawMaterialItem[];
  materials?: RawMaterialItem[];
  product_code?: string;
  sku_code?: string;
  branch_uid?: string;
  [key: string]: unknown;
}

export interface InventoryDocItem {
  id: string;
  item_name?: string;
  sku_code?: string;
  quantity?: number;
  [key: string]: unknown;
}

export interface MaterialRefAction {
  ref: FirebaseFirestore.DocumentReference;
  decreaseQty: number;
  invItem: InventoryDocItem;
}

export interface ExecuteProductionCompleteParams {
  db: Firestore;
  targetCompanyCode: string;
  orderId: string;
  idempotencyKey: string;
  orderData: ProductionOrderData;
  whId: string;
  verifiedUid: string;
  good_qty?: number;
  defect_qty?: number;
  actorBranchUid?: string;
}
