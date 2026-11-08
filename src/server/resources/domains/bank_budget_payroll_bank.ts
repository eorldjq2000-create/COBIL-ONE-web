import { z } from 'zod';
import { date, integer, json, money, nonnegativeMoney, positiveInteger,
  positiveMoney, resource, text, timestamp, uuid } from './bank_budget_payroll_fields';

const bankAccount = z.object({
  bank_code: text,
  masked_account: text,
  currency_code: z.string().trim().length(3).optional(),
}).strict();

const bankTransaction = z.object({
  bank_account_id: uuid,
  provider: text,
  provider_transaction_id: text,
  raw_payload: json,
  occurred_at: timestamp,
  amount_krw: money,
  summary: text.optional(),
}).strict();

const fixedAsset = z.object({
  asset_no: text,
  name: text,
  acquired_on: date,
  acquisition_cost_krw: money,
  useful_life_months: positiveInteger,
  residual_value_krw: money.optional(),
  depreciation_method: z.enum(['STRAIGHT_LINE', 'DECLINING_BALANCE']).optional(),
  opening_accumulated_depreciation_krw: nonnegativeMoney.optional(),
}).strict();

export const bankResources = [
  // 필수 암호문/해시는 범용 JSON 입력으로 받을 수 없다.
  resource('bank_account', bankAccount, {
    readOnly: true,
    requireMfa: true,
    hiddenColumns: ['account_ciphertext', 'account_hmac'],
    initialStatus: 'ACTIVE',
    editableStatuses: ['ACTIVE'],
    listColumns: ['bank_code', 'masked_account', 'currency_code', 'status',
      'created_at', 'updated_at'],
    filters: ['status'],
  }),
  resource('bank_transaction', bankTransaction, {
    readOnly: true,
    hiddenColumns: ['bank_account_id', 'raw_payload', 'raw_hash'],
    initialStatus: 'UNMATCHED',
    transitions: {
      UNMATCHED: ['PARTIALLY_MATCHED'],
      PARTIALLY_MATCHED: ['MATCHED', 'IGNORED'],
    },
    editableStatuses: ['UNMATCHED'],
    listColumns: ['bank_account_id', 'provider', 'provider_transaction_id',
      'occurred_at', 'amount_krw', 'status'],
    filters: ['bank_account_id', 'status', 'occurred_at'],
  }),
  resource('bank_reconciliation', z.object({
    bank_transaction_id: uuid,
    journal_line_id: uuid,
    open_item_id: uuid.nullable().optional(),
    match_method: z.enum(['AUTO', 'MANUAL']).optional(),
    confirmed_at: timestamp.nullable().optional(),
    reversed_by: uuid.nullable().optional(),
    reversal_reason: text.nullable().optional(),
    amount_krw: positiveMoney,
    matched_at: timestamp,
    reversed_at: timestamp.nullable().optional(),
  }).strict(), {
    readOnly: true,
    listColumns: ['bank_transaction_id', 'journal_line_id', 'amount_krw',
      'matched_at', 'reversed_at', 'created_at'],
    filters: ['bank_transaction_id', 'journal_line_id', 'matched_at'],
  }),
  resource('fixed_asset', fixedAsset, {
    updateSchema: fixedAsset.pick({ name: true, acquired_on: true,
      useful_life_months: true }).partial().strict(),
    initialStatus: 'DRAFT',
    transitions: { DRAFT: ['ACTIVE'], ACTIVE: ['DISPOSED'] },
    editableStatuses: ['DRAFT'],
    listColumns: ['asset_no', 'name', 'acquired_on', 'acquisition_cost_krw',
      'useful_life_months', 'residual_value_krw', 'depreciation_method',
      'opening_accumulated_depreciation_krw', 'status'],
    filters: ['status', 'acquired_on'],
  }),
  // 전표에 연결된 상각 및 자산 사건은 전용 처리기로만 기록한다.
  resource('depreciation_schedule', z.object({
    fixed_asset_id: uuid,
    posting_date: date,
    amount_krw: nonnegativeMoney,
    book_value_after_krw: nonnegativeMoney.optional(),
    journal_entry_id: uuid.nullable().optional(),
  }).strict(), {
    readOnly: true,
    initialStatus: 'PLANNED',
    editableStatuses: ['PLANNED'],
    listColumns: ['fixed_asset_id', 'posting_date', 'amount_krw', 'status',
      'journal_entry_id', 'created_at'],
    filters: ['fixed_asset_id', 'journal_entry_id', 'status', 'posting_date'],
  }),
  resource('asset_event', z.object({
    fixed_asset_id: uuid,
    event_type: text,
    event_date: date,
    amount_krw: money.nullable().optional(),
    journal_entry_id: uuid.nullable().optional(),
    details: json.optional(),
  }).strict(), {
    readOnly: true,
    listColumns: ['fixed_asset_id', 'event_type', 'event_date', 'amount_krw',
      'journal_entry_id', 'created_at'],
    filters: ['fixed_asset_id', 'journal_entry_id', 'event_date'],
  }),
];
