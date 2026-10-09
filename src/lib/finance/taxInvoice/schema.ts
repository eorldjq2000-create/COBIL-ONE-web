import { z } from 'zod';

export const PROVIDER_VALUES = ['POPBILL', 'MOCK'] as const;
export type Provider = (typeof PROVIDER_VALUES)[number];

export const PROVIDER_ENV_VALUES = ['mock', 'test', 'live'] as const;
export type ProviderEnv = (typeof PROVIDER_ENV_VALUES)[number];

export const MGT_KEY_TYPE_VALUES = ['SELL', 'BUY'] as const;
export type MgtKeyType = (typeof MGT_KEY_TYPE_VALUES)[number];

export const ISSUE_TYPE_VALUES = ['NORMAL', 'REVERSE', 'MODIFY'] as const;
export type IssueType = (typeof ISSUE_TYPE_VALUES)[number];

export const ISSUE_STATE_VALUES = [
  'PENDING',
  'ISSUED',
  'FAILED',
  'UNKNOWN',
  'UNKNOWN_REVIEW',
] as const;
export type IssueState = (typeof ISSUE_STATE_VALUES)[number];

export const NTS_STATUS_VALUES = [
  'WAITING',
  'SENT',
  'SUCCESS',
  'FAILED',
  'EXTERNAL',
] as const;
export type NtsStatus = (typeof NTS_STATUS_VALUES)[number];

export const REVERSE_STATE_VALUES = [
  'REQUESTED',
  'ISSUED',
  'REFUSED',
  'CANCELED',
] as const;
export type ReverseState = (typeof REVERSE_STATE_VALUES)[number];

export const MODIFY_CODE_VALUES = [1, 2, 3, 4, 5, 6] as const;
export type ModifyCode = (typeof MODIFY_CODE_VALUES)[number];

export const RECONCILE_STATE_VALUES = ['CONFIRM_CONFLICT'] as const;
export type ReconcileState = (typeof RECONCILE_STATE_VALUES)[number];

export const TaxInvoiceItemSchema = z.object({
  name: z.string().min(1).max(100),
  spec: z.string().max(60).optional(),
  qty: z.number().int().positive(),
  unit_price: z.number().int().nonnegative(),
  supply: z.number().int(),
  tax: z.number().int(),
});
export type TaxInvoiceItem = z.infer<typeof TaxInvoiceItemSchema>;

export const PartySnapshotSchema = z.object({
  corp_num: z.string().regex(/^\d{10}$/),
  corp_name: z.string().min(1).max(70),
  ceo_name: z.string().min(1).max(30),
  addr: z.string().min(1).max(150),
  biz_type: z.string().max(40).optional(),
  biz_class: z.string().max(40).optional(),
  email: z.string().max(100).optional(),
  contact_name: z.string().max(30).optional(),
});
export type PartySnapshot = z.infer<typeof PartySnapshotSchema>;

export const ClosedManuallySchema = z.object({
  by: z.string().min(1),
  at: z.string().or(z.unknown()),
  confirm_no: z.string().min(1),
  issued_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  note: z.string().max(200).optional(),
});
export type ClosedManually = z.infer<typeof ClosedManuallySchema>;

export const SourceRefSchema = z.object({
  type: z.enum(['SALES_ORDER', 'SHIPMENT']),
  id: z.string().min(1),
});
export type SourceRef = z.infer<typeof SourceRefSchema>;

export interface ParsedInvoiceFields {
  provider?: Provider;
  provider_env?: ProviderEnv;
  mgt_key?: string;
  mgt_key_type?: MgtKeyType;
  issue_type?: IssueType;
  issue_state?: IssueState;
  nts_status?: NtsStatus;
  nts_confirm_no?: string;
  nts_result_code?: string;
  nts_sent_at?: unknown;
  write_date?: string;
  items?: TaxInvoiceItem[];
  buyer_snapshot?: PartySnapshot;
  supplier_snapshot?: PartySnapshot;
  modify_code?: ModifyCode;
  org_invoice_id?: string;
  org_nts_confirm_no?: string;
  reverse_state?: ReverseState;
  ledger_deferred?: boolean;
  no_dup_confirmed_by?: string;
  no_dup_confirmed_at?: unknown;
  closed_manually?: ClosedManually;
  usage_month?: string;
  charged_coins?: number;
  coin_ledger_id?: string;
  idempotency_key_hash?: string;
  issue_error?: { code: string; message: string };
  issued_at?: unknown;
  branch_uid?: string;
  source?: SourceRef;
  modify_group_id?: string;
  modify_idx?: number;
  reconcile_state?: ReconcileState;
  conflict_with_invoice_id?: string;
  // 기존 레거시 필드
  status?: string;
  date?: string;
  supply_amount?: number;
  tax_amount?: number;
  type?: string;
  client?: string;
  client_id?: string;
}

export function readInvoiceFields(
  raw: Record<string, unknown> | null | undefined
): ParsedInvoiceFields {
  if (!raw || typeof raw !== 'object') {
    return {};
  }

  const result: ParsedInvoiceFields = {};

  if (typeof raw.provider === 'string' && (PROVIDER_VALUES as readonly string[]).includes(raw.provider)) {
    result.provider = raw.provider as Provider;
  }
  if (typeof raw.provider_env === 'string' && (PROVIDER_ENV_VALUES as readonly string[]).includes(raw.provider_env)) {
    result.provider_env = raw.provider_env as ProviderEnv;
  }
  if (typeof raw.mgt_key === 'string') result.mgt_key = raw.mgt_key;
  if (typeof raw.mgt_key_type === 'string' && (MGT_KEY_TYPE_VALUES as readonly string[]).includes(raw.mgt_key_type)) {
    result.mgt_key_type = raw.mgt_key_type as MgtKeyType;
  }
  if (typeof raw.issue_type === 'string' && (ISSUE_TYPE_VALUES as readonly string[]).includes(raw.issue_type)) {
    result.issue_type = raw.issue_type as IssueType;
  }
  if (typeof raw.issue_state === 'string' && (ISSUE_STATE_VALUES as readonly string[]).includes(raw.issue_state)) {
    result.issue_state = raw.issue_state as IssueState;
  }
  if (typeof raw.nts_status === 'string' && (NTS_STATUS_VALUES as readonly string[]).includes(raw.nts_status)) {
    result.nts_status = raw.nts_status as NtsStatus;
  }
  if (typeof raw.nts_confirm_no === 'string') result.nts_confirm_no = raw.nts_confirm_no;
  if (typeof raw.nts_result_code === 'string') result.nts_result_code = raw.nts_result_code;
  if (raw.nts_sent_at !== undefined) result.nts_sent_at = raw.nts_sent_at;

  const rawDate = typeof raw.write_date === 'string' ? raw.write_date : (typeof raw.date === 'string' ? raw.date : undefined);
  if (rawDate) result.write_date = rawDate;

  if (typeof raw.modify_code === 'number' && (MODIFY_CODE_VALUES as readonly number[]).includes(raw.modify_code)) {
    result.modify_code = raw.modify_code as ModifyCode;
  }
  if (typeof raw.org_invoice_id === 'string') result.org_invoice_id = raw.org_invoice_id;
  if (typeof raw.org_nts_confirm_no === 'string') result.org_nts_confirm_no = raw.org_nts_confirm_no;
  if (typeof raw.reverse_state === 'string' && (REVERSE_STATE_VALUES as readonly string[]).includes(raw.reverse_state)) {
    result.reverse_state = raw.reverse_state as ReverseState;
  }
  if (typeof raw.ledger_deferred === 'boolean') result.ledger_deferred = raw.ledger_deferred;
  if (typeof raw.branch_uid === 'string') result.branch_uid = raw.branch_uid;
  if (typeof raw.modify_group_id === 'string') result.modify_group_id = raw.modify_group_id;
  if (typeof raw.modify_idx === 'number') result.modify_idx = raw.modify_idx;
  if (raw.reconcile_state === 'CONFIRM_CONFLICT') result.reconcile_state = 'CONFIRM_CONFLICT';
  if (typeof raw.conflict_with_invoice_id === 'string') result.conflict_with_invoice_id = raw.conflict_with_invoice_id;

  if (typeof raw.status === 'string') result.status = raw.status;
  if (typeof raw.date === 'string') result.date = raw.date;
  if (typeof raw.supply_amount === 'number') result.supply_amount = raw.supply_amount;
  if (typeof raw.tax_amount === 'number') result.tax_amount = raw.tax_amount;
  if (typeof raw.type === 'string') result.type = raw.type;
  if (typeof raw.client === 'string') result.client = raw.client;
  if (typeof raw.client_id === 'string') result.client_id = raw.client_id;

  return result;
}
