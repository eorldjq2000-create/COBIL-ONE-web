import { findAccount } from '@/lib/finance/accountChart';
import { toKstDateString } from '@/lib/kst';
import { JournalEntrySchema, assertBalanced, type JournalEntry } from '@/validators/journalEntry.schema';

export interface BuildExpenseJournalParams {
  title: string;
  category?: string;
  amount: number;
  date?: string;
  branch?: string;
  memo?: string;
  created_by: string;
  approval_doc_id?: string;
  account_code?: string;
  department_id?: string | null;
  post_review?: 'PENDING' | 'DONE' | null;
  source?: string;
  receipt_url?: string | null;
  source_doc_id?: string;
  description?: string;
}

/**
 * 지출 승인 / 간이지출 / 재무 직접 등록 시 생성할 회계 전표 객체 빌더
 */
export function buildExpenseJournal(params: BuildExpenseJournalParams): JournalEntry | null {
  const safeAmount = Math.floor(params.amount || 0);
  if (safeAmount <= 0) {
    return null;
  }

  const isValidDate = typeof params.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.date);
  const todayStr = isValidDate ? params.date! : toKstDateString();

  let expCode = '848';
  if (params.account_code) {
    const acc = findAccount(params.account_code);
    if (acc && acc.category === '비용' && acc.code.startsWith('8')) {
      expCode = acc.code;
    }
  }
  const expAccount = findAccount(expCode) || { code: '848', name: '잡비' };
  const payableAccount = findAccount('253') || { code: '253', name: '미지급금' };

  const memoText = params.title || params.memo || null;
  const lines = [
    {
      account_code: expAccount.code,
      account_name: expAccount.name,
      debit: safeAmount,
      credit: 0,
      memo: memoText,
    },
    {
      account_code: payableAccount.code,
      account_name: payableAccount.name,
      debit: 0,
      credit: safeAmount,
      memo: memoText,
    },
  ];

  const journalData = {
    type: 'MANUAL' as const,
    date: todayStr,
    total_amount: safeAmount,
    description: params.description || `[승인완료] ${params.title}`,
    status: 'POSTED' as const,
    category: params.category || '지출결의',
    branch: params.branch || '본사',
    source: params.source || 'APPROVAL_EXPENSE',
    source_doc_id: params.source_doc_id || params.approval_doc_id || null,
    lines,
    created_by: params.created_by,
    department_id: params.department_id ?? null,
    post_review: params.post_review ?? null,
    receipt_url: params.receipt_url ?? null,
  };

  const parsed = JournalEntrySchema.parse(journalData);
  assertBalanced(parsed);

  return parsed;
}
