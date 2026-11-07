export type BucketType = 'DAY' | 'WEEK';

export interface CrpOptions {
  start_date: string;
  end_date: string;
  bucket_type: BucketType;
  utilization_rate: number;
}

export interface CrpPlan {
  id: string;
  routing_id: string;
  quantity: string;
  scheduled_date: string;
}

export interface CrpOperation {
  routing_id: string;
  work_center_id: string;
  setup_minutes: string;
  run_minutes: string;
}

export interface CrpCapacity {
  id: string;
  equipment_count: number;
  daily_hours: string;
}

export interface CrpInput extends CrpOptions {
  plans: CrpPlan[];
  operations: CrpOperation[];
  capacities: CrpCapacity[];
}

export interface CrpCell {
  work_center_id: string;
  bucket_date: string;
  bucket_end: string;
  bucket: string;
  load_minutes: string;
  capacity_minutes: string;
  utilization_pct: string;
  status: 'NORMAL' | 'WARNING' | 'OVERLOAD';
  overloaded: boolean;
}

export class CrpInputError extends Error {
  constructor() {
    super('INVALID_CRP_INPUT');
  }
}
