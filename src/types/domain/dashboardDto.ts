// Shared Dashboard and Inventory Types

export interface InventoryItemDto {
  item_id: string;
  list_id: string;
  folder_id: string;
  item_name: string;
  sku_code: string;
  quantity: number;
  unit: string;
  safety_stock: number;
  status: string;
  updated_at?: string | number | { seconds?: number; toDate?: () => Date } | null;
  expiration_date?: string;
  max_stock?: number;
  category?: string;
  price?: number;
  is_deleted?: boolean;
  _diffDays?: number;
}

// Alias for backward compatibility
export type Item = InventoryItemDto;

export interface MonthlyMarginDto {
  monthStr: string;
  month: string;
  revenue: number;
  cogs: number;
  margin: number;
}

export type MonthlyMargin = MonthlyMarginDto;

export interface ApprovalStepItemDto {
  step: number;
  role: string;
  name: string;
  uid?: string;
  status: string;
  approver_name?: string;
  approver_uid?: string;
  comment?: string;
  acted_at?: string;
}

export interface ApprovalDocItemDto {
  id: string;
  _originalCollection?: string;
  doc_type?: string;
  title?: string;
  requester_uid?: string;
  requester_name?: string;
  drafter_uid?: string;
  drafter_name?: string;
  approver_name?: string;
  approver_uid?: string;
  approval_line?: ApprovalStepItemDto[];
  current_step_index?: number;
  pending_since?: string;
  branch?: string;
  amount?: number | null;
  content?: string;
  status?: string;
  created_at?: { seconds?: number; toDate?: () => Date; toMillis?: () => number };
  comments?: unknown[];
  leave_type?: string;
  start_date?: string;
  end_date?: string;
  reason?: string;
  [key: string]: unknown;
}

export type ApprovalDocItem = ApprovalDocItemDto;
