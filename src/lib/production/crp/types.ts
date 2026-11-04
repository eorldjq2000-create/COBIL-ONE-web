export type CrpBucketType = 'WEEK' | 'DAY';

export interface CrpRoutingStep {
  item: string;
  stationName: string;
  stepNumber?: number;
  standard_hours?: number; // matching COST-1
  workcenter?: string;
}

export interface CrpPlanItem {
  id: string;
  item_code?: string;
  product_name?: string;
  item_name?: string;
  quantity: number;
  scheduled_date: string; // YYYY-MM-DD
  status?: string;
}

export interface WorkCenterCapacityInput {
  workcenter: string;
  equipment_count: number;
  daily_hours?: number; // default 8
  operating_days?: number[]; // [1,2,3,4,5] (Mon-Fri)
}

export interface CrpContributingOrder {
  order_id: string;
  item_name: string;
  qty: number;
  load_min: number;
}

export interface CrpHeatmapCell {
  workcenter: string;
  bucket: string; // '2026-W45' or '2026-11-05'
  bucket_label: string; // 'W45' or '11-05'
  start_date: string; // YYYY-MM-DD
  end_date: string; // YYYY-MM-DD
  load_min: number;
  capacity_min: number;
  util: number; // percentage (e.g. 128)
  status: 'NORMAL' | 'WARNING' | 'OVERLOAD';
  contributing_orders: CrpContributingOrder[];
}

export interface MissingStandardHourItem {
  item: string;
  station_name: string;
  reason: string;
}

export interface CrpCalculationResult {
  bucket_type: CrpBucketType;
  utilization_rate: number; // e.g. 85 (%)
  workcenters: string[];
  buckets: string[];
  heatmap: CrpHeatmapCell[];
  missing_standard_hours: MissingStandardHourItem[];
}

export interface CrpRunSnapshot extends CrpCalculationResult {
  id: string;
  start_date: string;
  end_date: string;
  created_at: string;
  created_by: string;
}

export interface CrpSettings {
  default_utilization_rate: number; // default 85
  default_daily_hours: number; // default 8
  workcenter_equipments: Record<string, number>;
}
