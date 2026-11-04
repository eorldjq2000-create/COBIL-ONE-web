import { SampleRequest, SampleStatus, SampleResult } from '@/lib/sales/samples/types';

export interface SampleFormItem {
  item_id: string;
  item_name: string;
  qty: number;
  warehouse_id?: string;
  unit_cost?: number;
  notes?: string;
}

export interface SampleFormData {
  client_id: string;
  client_name: string;
  opportunity_id?: string;
  opportunity_name?: string;
  warehouse_id?: string;
  request_date?: string;
  due_date?: string;
  notes?: string;
  items: SampleFormItem[];
}

export type { SampleRequest, SampleStatus, SampleResult };
