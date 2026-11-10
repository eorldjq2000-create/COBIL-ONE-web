export type EcoStatus = 'DRAFT' | 'REVIEW' | 'APPROVED' | 'EFFECTIVE' | 'REJECTED';
export type BomVersionStatus = 'ACTIVE' | 'SUPERSEDED' | 'DRAFT';
export type DrawingStatus = 'ACTIVE' | 'SUPERSEDED' | 'OBSOLETE';

export interface BomMaterial {
  name: string;
  qty: number;
  unit: string;
  sku_code?: string;
  item_id?: string;
}

export interface BomVersionDoc {
  id: string;
  rev: string;
  effective_date: string;
  status: BomVersionStatus;
  materials: BomMaterial[];
  product_name: string;
  product_code?: string;
  unit: string;
  warehouse_ids?: string[];
  warehouse_name?: string;
  eco_id?: string | null;
  note?: string;
  created_at?: unknown;
  created_by?: string;
}

export interface DrawingFileRef {
  id: string;
  name: string;
  url?: string;
  r2_key?: string;
  size?: number;
  mime?: string;
}

export interface DrawingDoc {
  id: string;
  item_id: string;
  rev: string;
  file: DrawingFileRef;
  status: DrawingStatus;
  created_at?: unknown;
  created_by?: string;
  branch_uid?: string;
  file_object_id?: string | null;
}

export interface EcoImpactOrder {
  orderId: string;
  orderNo?: string;
  product_name: string;
  quantity: number;
  status: string;
  bom_rev?: string;
}

export interface EcoImpactStockDetail {
  itemId: string;
  name?: string;
  qty: number;
  warehouseName?: string;
}

export interface EcoImpactPo {
  poId: string;
  poNo?: string;
  status: string;
  itemId: string;
  remainingQty: number;
}

export interface EcoImpactParentAssembly {
  bomId: string;
  product_name: string;
  product_code?: string;
  current_rev?: string;
  matchedMaterials: string[];
}

export interface EcoImpactSummary {
  open_orders: EcoImpactOrder[];
  stock_qty: number;
  open_pos: EcoImpactPo[];
  stock_details?: EcoImpactStockDetail[];
  affected_parents?: EcoImpactParentAssembly[];
  summary: {
    openOrderCount: number;
    totalStockQty: number;
    openPoCount: number;
    affectedParentCount: number;
  };
}

export interface EcoDoc {
  id: string;
  no: string;
  title: string;
  bom_id: string;
  item_ids: string[];
  reason: string;
  from_rev: string;
  to_rev: string;
  effective_date: string;
  impact: EcoImpactSummary;
  approval_doc_id: string | null;
  status: EcoStatus;
  new_materials: BomMaterial[];
  drawing_id?: string | null;
  created_at?: unknown;
  created_by?: string;
  updated_at?: unknown;
  branch_uid?: string;
  rejection_reason?: string;
}
