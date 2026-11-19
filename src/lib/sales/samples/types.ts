export type SampleStatus = 'DRAFT' | 'REQUESTED' | 'SHIPPED' | 'RETURNED' | 'CLOSED';

export type SampleResult = 'ACCEPTED' | 'REJECTED' | null;

export interface SampleItem {
  item_id: string;
  item_name: string;
  qty: number;
  warehouse_id?: string;
  unit_cost?: number;
  notes?: string;
}

export interface SampleHistoryEntry {
  timestamp: string;
  from_status: SampleStatus;
  to_status: SampleStatus;
  actor_uid: string;
  actor_name: string;
  action: string;
  reason?: string;
  note?: string;
}

export interface SampleRequest {
  id: string;
  sample_no: string;
  company_code: string;
  opportunity_id?: string;
  opportunity_name?: string;
  client_id: string;
  client_name: string;
  branch_id?: string;
  branch_uid?: string;
  items: SampleItem[];
  status: SampleStatus;
  result?: SampleResult;
  request_date: string;
  shipment_date?: string | null;
  due_date?: string | null;
  return_date?: string | null;
  closed_date?: string | null;
  notes?: string;
  history: SampleHistoryEntry[];
  stock_out_completed: boolean;
  total_cost?: number;
  created_at: string;
  created_by: string;
  created_by_name: string;
  updated_at: string;
  updated_by: string;
  updated_by_name?: string;
}
