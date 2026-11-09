export type CurrencyCode = 'KRW' | 'USD' | 'EUR' | 'JPY' | 'CNY';

export interface QuotationLineItem {
  item_id: string;
  quantity: number | string;
  unit_price: number | string;
  discount_amount_krw?: number | string;
  tax_amount_krw?: number | string;
}

export interface ConvertQuotationInput {
  delivery_due_date?: string;
  shipping_address?: Record<string, unknown>;
  recipient_name?: string;
}

export interface ContractActInput {
  action: 'ACTIVATE' | 'SUSPEND' | 'TERMINATE';
  reason?: string;
  file_id?: string;
}

export interface SalesOrderLineInput {
  item_id: string;
  quantity: number | string;
  unit_price: number | string;
  delivery_due_date?: string;
}

export interface CreateSalesOrderInput {
  party_id: string;
  contract_id?: string;
  order_date?: string;
  delivery_due_date?: string;
  shipping_address?: Record<string, unknown>;
  recipient_name?: string;
  currency_code?: CurrencyCode;
  lines: SalesOrderLineInput[];
}

export interface SalesReturnLineInput {
  sales_order_line_id: string;
  quantity: number | string;
  reason: string;
}

export interface CreateSalesReturnInput {
  sales_order_id: string;
  requested_on?: string;
  lines: SalesReturnLineInput[];
}

export interface SalesReturnActInput {
  action: 'APPROVE' | 'RECEIVE' | 'REFUND' | 'CLOSE' | 'CANCEL';
  reason?: string;
}

export type CrmActInput =
  | {
      entity: 'lead';
      action: 'QUALIFY' | 'CONVERT';
      party_id?: string;
      legal_name?: string;
      trade_name?: string;
    }
  | {
      entity: 'opportunity';
      action: 'TRANSITION';
      to_stage: string;
      probability?: number;
      status?: 'OPEN' | 'WON' | 'LOST' | 'CANCELLED';
    };

export interface SalesSummaryQuery {
  date_from?: string;
  date_to?: string;
  branch_id?: string;
}

export interface BusinessCardOcrInput {
  file_id: string;
  selected_fields?: Array<'company_name' | 'contact_name' | 'email' | 'phone' | 'address' | 'title'>;
  notice_version: string;
  consent_acknowledged: boolean;
  idempotency_key?: string;
}
