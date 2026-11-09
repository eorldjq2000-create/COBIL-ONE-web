import { z } from 'zod';
import { date, money, positiveInteger, positiveMoney, resource, text,
  timestamp, uuid } from './bank_budget_payroll_fields';

const expense = z.object({ claimant_id: uuid, expense_date: date }).strict();
const corporateCard = z.object({
  card_token: text,
  masked_card_no: text,
  holder_member_id: uuid.nullable().optional(),
}).strict();

export const expenseResources = [
  resource('expense_claim', expense, {
    readOnly: true,
    updateSchema: expense.pick({ expense_date: true }).partial().strict(),
    documentType: 'EXP',
    docDateColumn: 'expense_date',
    initialStatus: 'DRAFT',
    transitions: {
      DRAFT: ['SUBMITTED'], SUBMITTED: ['APPROVED', 'REJECTED'],
      APPROVED: ['PAID'], REJECTED: ['PAID'],
    },
    editableStatuses: ['DRAFT'],
    listColumns: ['document_no', 'claimant_id', 'expense_date', 'status',
      'created_at', 'updated_at'],
    filters: ['claimant_id', 'status', 'expense_date'],
  }),
  resource('expense_line', z.object({
    expense_claim_id: uuid,
    line_no: positiveInteger,
    account_id: uuid.nullable().optional(),
    dimension_id: uuid.nullable().optional(),
    amount_krw: positiveMoney,
    tax_amount_krw: money.optional(),
    receipt_file_id: uuid.nullable().optional(),
  }).strict(), {
    readOnly: true,
    listColumns: ['expense_claim_id', 'line_no', 'account_id', 'amount_krw',
      'tax_amount_krw', 'receipt_file_id'],
    filters: ['expense_claim_id', 'account_id', 'receipt_file_id'],
  }),
  resource('corporate_card', corporateCard, {
    updateSchema: corporateCard.pick({ holder_member_id: true }).partial().strict(),
    requireMfa: true,
    hiddenColumns: ['card_token', 'masked_card_no'],
    initialStatus: 'ACTIVE',
    editableStatuses: ['ACTIVE'],
    listColumns: ['holder_member_id', 'status', 'created_at', 'created_by',
      'updated_at', 'updated_by'],
    filters: ['holder_member_id', 'status'],
  }),
  resource('card_transaction', z.object({
    corporate_card_id: uuid,
    provider_transaction_id: text,
    approved_at: timestamp,
    amount_krw: money,
    merchant_name: text.nullable().optional(),
    original_transaction_id: uuid.nullable().optional(),
    account_id: uuid.nullable().optional(),
    dimension_id: uuid.nullable().optional(),
  }).strict(), {
    // 공급자 거래 원문은 수집·대사 처리기가 기록한다.
    readOnly: true,
    initialStatus: 'UNCLAIMED',
    transitions: { UNCLAIMED: ['CLAIMED'], CLAIMED: ['POSTED'] },
    editableStatuses: ['UNCLAIMED'],
    listColumns: ['corporate_card_id', 'provider_transaction_id', 'approved_at',
      'amount_krw', 'merchant_name', 'original_transaction_id', 'status'],
    filters: ['corporate_card_id', 'original_transaction_id', 'status', 'approved_at'],
  }),
  resource('card_claim', z.object({
    card_transaction_id: uuid,
    expense_line_id: uuid,
    claimed_amount_krw: positiveMoney,
  }).strict(), {
    readOnly: true,
    listColumns: ['card_transaction_id', 'expense_line_id', 'claimed_amount_krw',
      'created_at', 'updated_at', 'created_by'],
    filters: ['card_transaction_id', 'expense_line_id'],
  }),
];
