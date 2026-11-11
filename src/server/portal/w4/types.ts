import type { PoolClient } from 'pg';
import type { ZodSchema } from 'zod';

export interface PortalPrincipal {
  id: string;
  company_id: string;
  party_id: string;
  auth_user_id: string | null;
  status: 'ACTIVE' | 'SUSPENDED' | 'REVOKED';
  created_at: string;
  party_name?: string;
  company_name?: string;
}

export interface PortalInvite {
  id: string;
  company_id: string;
  party_id: string;
  token_hash: Buffer;
  expires_at: string;
  status: 'PENDING' | 'ACCEPTED' | 'EXPIRED' | 'REVOKED';
  created_at: string;
  created_by?: string | null;
}

export interface PortalSessionContext {
  principalId: string;
  companyId: string;
  partyId: string;
  authUserId: string;
  status: string;
  partyName: string;
  companyName: string;
  email?: string;
}

export interface PortalRouteContext<TInput = any> {
  req: Request;
  session: PortalSessionContext;
  client: PoolClient;
  params: Record<string, string>;
  input: TInput;
}

export interface PortalRouteDefinition<TInput = any, TOutput = any> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readOnly?: boolean;
  schema?: ZodSchema<TInput>;
  handler: (ctx: PortalRouteContext<TInput>) => Promise<TOutput>;
}

export interface PortalOrderDto {
  id: string;
  document_no: string;
  order_date: string;
  delivery_due_date: string | null;
  currency_code: string;
  total_amount_krw: number | string;
  status: string;
  lines?: PortalOrderLineDto[];
}

export interface PortalOrderLineDto {
  id: string;
  line_no: number;
  item_id: string;
  quantity: number | string;
  unit_price_krw: number | string;
  supply_amount_krw: number | string;
  tax_amount_krw: number | string;
  total_amount_krw: number | string;
}

export interface PortalShipmentDto {
  id: string;
  document_no: string;
  sales_order_id: string | null;
  carrier_id: string | null;
  tracking_no: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  status: string;
  lines?: PortalShipmentLineDto[];
}

export interface PortalShipmentLineDto {
  id: string;
  shipment_id: string;
  item_id: string;
  quantity: number | string;
}

export interface PortalInvoiceDto {
  id: string;
  document_no: string;
  supplier_party_id: string;
  customer_party_id: string;
  issue_date: string;
  supply_amount_krw: number | string;
  tax_amount_krw: number | string;
  status: string;
  approval_no: string | null;
  lines?: PortalInvoiceLineDto[];
}

export interface PortalInvoiceLineDto {
  id: string;
  line_no: number;
  description: string;
  quantity: number | string;
  unit_price_krw: number | string;
  supply_amount_krw: number | string;
  tax_amount_krw: number | string;
}

export interface PortalLedgerDto {
  id: string;
  party_id: string;
  due_date: string | null;
  original_amount_krw: number | string;
  status: string;
  created_at: string;
}

export interface PortalLedgerEntryDto {
  date: string;
  type: 'SALE' | 'COLLECTION';
  amount: number;
  balance: number;
  ref_no: string | null;
}

export interface PortalLedgerStatementDto {
  balance: number;
  as_of: string;
  opening_balance: number;
  entries: PortalLedgerEntryDto[];
  truncated: boolean;
}

export interface PortalDocumentAccessDto {
  id: string;
  portal_principal_id: string;
  document_type: string;
  document_id: string;
  published_at: string;
  expires_at: string | null;
  original_name?: string;
  mime_type?: string;
}

export interface PortalMeDto {
  principal_id: string;
  company_id: string;
  company_name: string;
  party_id: string;
  party_name: string;
  auth_user_id: string;
  status: string;
  email?: string;
  name: string;
  settings: {
    show_ledger: boolean;
  };
}

export interface PortalInviteCreatedDto {
  invite_id: string;
  token: string;
  expires_at: string;
  party_id: string;
}
