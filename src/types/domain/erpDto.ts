// Domain DTO Types for COBIL-ONE ERP Core

export type QuoteStatus = 'DRAFT' | 'SENT' | 'ACCEPTED' | 'REVISED' | 'EXPIRED' | 'REJECTED' | 'CONVERTED';

export interface QuoteItemDto {
  canonicalCode: string;
  matCode?: string;
  skuCode?: string;
  itemName: string;
  spec?: string;
  unit?: string;
  qty: number;
  unitPrice: number;
  supplyAmount: number;
  taxAmount: number;
}

export interface QuoteRevisionSnapshot {
  version: number;
  items: QuoteItemDto[];
  total_amount: number;
  total_supply: number;
  total_tax: number;
  status: QuoteStatus;
  locked_at: string | null;
  revised_at: string;
  revised_by: string;
  revised_by_name: string;
  reason: string;
}

export interface SalesQuoteDto {
  id: string;
  quote_number: string;
  version: number;
  status: QuoteStatus;
  customer_id: string;
  customer_name: string;
  items: QuoteItemDto[];
  total_supply: number;
  total_tax: number;
  total_amount: number;
  locked_at: string | null;
  expires_at: string;
  notes?: string;
  revision_history: QuoteRevisionSnapshot[];
  created_by: string;
  created_by_name: string;
  created_at: string;
  updated_at: string;
}

export type CapaStage =
  | 'D1_TEAM_ASSIGNED'
  | 'D2_D3_CONTAINMENT'
  | 'D4_ROOT_CAUSE'
  | 'D5_D6_ACTION'
  | 'D7_PREVENTION'
  | 'CLOSED';

export interface QmsCapaDto {
  id: string;
  capa_number: string;
  title: string;
  source: 'NCR_ESCALATION' | 'INTERNAL_AUDIT' | 'CUSTOMER_CLAIM';
  ncr_id?: string;
  ncr_number?: string;
  item_code: string;
  item_name: string;
  lot_number?: string;
  affected_qty: number;
  status: CapaStage;
  d1_team: string[];
  d2_problem: string;
  d3_containment: string;
  d4_root_cause_5why: string;
  d5_corrective_action: string;
  d6_implementation_plan: string;
  d7_prevent_recurrence: string;
  target_date: string;
  issuer_id: string;
  issuer_name: string;
  created_at: string;
  updated_at: string;
}

export type BranchTier = 'HEADQUARTERS' | 'HUB_CENTER' | 'AGENCY_BRANCH';

export interface BranchDto {
  id: string;
  name: string;
  tier: BranchTier;
  parent_hub_id?: string;
  managed_branch_ids?: string[];
  address?: string;
  contact?: string;
  status: 'ACTIVE' | 'INACTIVE';
}
