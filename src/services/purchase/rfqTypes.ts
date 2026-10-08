export class RfqError extends Error {
  constructor(message: string, public status = 400, public code = 'RFQ_ERROR') {
    super(message);
    this.name = 'RfqError';
  }
}

export type RfqStatus = 'OPEN' | 'AWARDING' | 'AWARDED' | 'CANCELED';

export interface RfqVendor {
  vendor_id: string;
  vendor_name: string;
  [key: string]: unknown;
}

export interface RfqDoc {
  id: string;
  rfq_number: string;
  pr_id: string;
  title: string;
  items: any[];
  vendors: RfqVendor[];
  due_date: string;
  status: RfqStatus;
  award_key: string | null;
  awarded_vendor_id: string | null;
  award_reason: string | null;
  po_id: string | null;
  branch_uid: string;
  created_by: string;
  created_at: string;
  updated_at?: string;
  canceled_at?: string;
  canceled_by?: string;
  [key: string]: unknown;
}

export interface QuoteLine {
  item_id: string;
  unit_price: number;
  lead_time_days?: number;
  moq?: number;
  [key: string]: unknown;
}

export interface QuoteDoc {
  id?: string;
  vendor_id: string;
  lines: QuoteLine[];
  total_amount: number;
  valid_until: string | null;
  memo: string;
  revision: number;
  entered_by: string;
  entered_at: string;
  [key: string]: unknown;
}
