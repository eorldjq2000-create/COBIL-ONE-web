export interface CostSettings {
  labor_rate_per_hour: number;
  overhead_accounts: string[];
  allocation_base: 'LABOR_HOURS' | 'LABOR_COST' | 'MACHINE_HOURS';
  overhead_rate_per_hour?: number;
  updated_at?: string;
  updated_by?: string;
}

export interface StandardCostMaterial {
  item_id?: string;
  name: string;
  sku?: string | null;
  qty: number;
  unit?: string;
  unit_cost: number;
  total_cost: number;
  is_fallback?: boolean;
  has_missing_price?: boolean;
  children?: StandardCostMaterial[];
}

export interface StandardCostRouting {
  step_number?: number;
  station_name: string;
  standard_hours: number;
  labor_rate: number;
  labor_cost: number;
  overhead_rate: number;
  overhead_cost: number;
}

export interface StandardCostItem {
  id?: string;
  item_id: string;
  item_name: string;
  sku?: string | null;
  version: string;
  effective_date: string;
  material_cost: number;
  labor_cost: number;
  overhead_cost: number;
  total_cost: number;
  materials: StandardCostMaterial[];
  routings: StandardCostRouting[];
  missing_price_count: number;
  calculated_at: string;
}

export type PrimaryVarianceCause =
  | '재료 가격'
  | '재료 수량'
  | '노무 임률'
  | '노무 능률'
  | '간접비'
  | '차이 없음';

export interface ExcludedOrder {
  order_id: string;
  product_name: string;
  quantity: number;
  reason: string;
}

export interface CostVarianceResult {
  order_id: string;
  product_name: string;
  sku?: string | null;
  quantity: number;
  standard_material_cost: number;
  standard_labor_cost: number;
  standard_overhead_cost: number;
  standard_total_cost: number;
  actual_material_cost: number;
  actual_labor_cost: number;
  actual_overhead_cost: number;
  actual_total_cost: number;
  total_variance: number;
  material_price_variance: number;
  material_qty_variance: number;
  labor_rate_variance: number;
  labor_eff_variance: number;
  overhead_variance: number;
  primary_cause: PrimaryVarianceCause;
  status?: 'CALCULATED' | 'EXCLUDED';
  excluded?: boolean;
  exclude_reason?: string;
}

export interface MonthlyCostRun {
  run_id: string;
  month: string;
  executed_at: string;
  executed_by: string;
  status: 'CONFIRMED' | 'DRAFT';
  input_hash: string;
  total_standard_cost: number;
  total_actual_cost: number;
  total_variance: number;
  orders: CostVarianceResult[];
  excluded?: ExcludedOrder[];
  excluded_orders?: ExcludedOrder[];
  excluded_count?: number;
}
