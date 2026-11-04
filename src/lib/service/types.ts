export type ServiceTicketStatus =
  | 'RECEIVED'
  | 'ASSIGNED'
  | 'IN_REPAIR'
  | 'DONE'
  | 'CLOSED'
  | 'CANCELLED';

export type WarrantyStatus = 'IN' | 'OUT' | 'UNKNOWN';

export type ServiceMode = 'VISIT' | 'CARRY_IN';

export interface PartUsage {
  item_id: string;
  item_name?: string;
  qty: number;
  unit_price: number;
  issued_tx_id?: string;
  warehouse_id?: string;
}

export interface TicketHistoryItem {
  at: string;
  action: string;
  by: string;
  note?: string;
}

export interface ServiceTicket {
  id: string;
  no: string;
  client_id: string;
  client_name?: string;
  item_id: string;
  item_name?: string;
  serial?: string;
  symptom: string;
  photos: string[];
  warranty: WarrantyStatus;
  assignee_uid?: string;
  assignee_name?: string;
  mode: ServiceMode;
  status: ServiceTicketStatus;
  parts: PartUsage[];
  labor_minutes: number;
  labor_rate: number;
  charge_total: number;
  invoice_ref?: string;
  history: TicketHistoryItem[];
  branch_uid?: string;
  is_recurrent?: boolean;
  recurrent_ref_id?: string;
  created_at: string;
  updated_at?: string;
  created_by?: string;
}

export interface CreateTicketInput {
  client_id: string;
  client_name?: string;
  item_id: string;
  item_name?: string;
  serial?: string;
  symptom: string;
  photos?: string[];
  mode?: ServiceMode;
  branch_uid?: string;
  assignee_uid?: string;
  assignee_name?: string;
}

export interface AssignTicketInput {
  assignee_uid: string;
  assignee_name?: string;
  mode?: ServiceMode;
  note?: string;
}

export interface AddPartsInput {
  warehouse_id: string;
  parts: Array<{
    item_id: string;
    item_name?: string;
    qty: number;
    unit_price: number;
  }>;
  note?: string;
}

export interface CompleteTicketInput {
  labor_minutes: number;
  labor_rate?: number;
  note?: string;
}

export interface ChargeTicketInput {
  billing_date?: string;
  note?: string;
}

export interface TicketStats {
  total_count: number;
  recurrent_count: number;
  recurrent_rate: number;
  status_counts: Record<ServiceTicketStatus, number>;
  symptom_breakdown: Array<{ symptom: string; count: number }>;
}
