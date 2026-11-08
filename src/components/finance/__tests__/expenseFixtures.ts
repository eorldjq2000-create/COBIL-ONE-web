import { ids } from '@/hooks/inventory/__tests__/v2Fixtures';

export function expenseRecords(): Record<string, Record<string, unknown>[]> {
  return {
    'expense-claims': [
      { id: ids.claim, document_no: 'EXP-2026-001', claimant_id: ids.party, expense_date: '2026-11-01', status: 'DRAFT' },
      { id: ids.count, document_no: 'EXP-2026-002', claimant_id: ids.party, expense_date: '2026-11-02', status: 'APPROVED' },
    ],
    'expense-lines': [
      { id: ids.line, expense_claim_id: ids.claim, line_no: 1, account_id: null,
        amount_krw: '9007199254740993', tax_amount_krw: '0', receipt_file_id: null },
      { id: ids.receipt, expense_claim_id: ids.count, line_no: 1, account_id: null,
        amount_krw: '7', tax_amount_krw: '0', receipt_file_id: null },
    ],
    'corporate-cards': [{ id: ids.card, holder_member_id: null, status: 'ACTIVE' }],
    'card-transactions': [
      { id: ids.transaction, corporate_card_id: ids.card, provider_transaction_id: 'PROVIDER-1',
        approved_at: '2026-10-31T15:30:00Z', amount_krw: '9007199254740993', merchant_name: '실제 가맹점',
        original_transaction_id: null, status: 'CLAIMED' },
      { id: ids.order, corporate_card_id: ids.card, provider_transaction_id: 'PROVIDER-2',
        approved_at: '2026-11-30T15:30:00Z', amount_krw: '200', merchant_name: '다음 달 가맹점',
        original_transaction_id: null, status: 'UNCLAIMED' },
    ],
    'card-claims': [{ id: ids.party, card_transaction_id: ids.transaction, expense_line_id: ids.line, claimed_amount_krw: '3' }],
  };
}
