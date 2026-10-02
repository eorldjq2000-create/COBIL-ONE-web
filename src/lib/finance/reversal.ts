import {
  JournalEntrySchema,
  assertBalanced,
  type JournalEntry,
  type JournalLine,
} from '@/validators/journalEntry.schema';

const VALID_TYPES = ['income', 'expense', 'transfer', 'MANUAL'] as const;
type ValidJournalType = (typeof VALID_TYPES)[number];

function isValidJournalType(val: unknown): val is ValidJournalType {
  return typeof val === 'string' && VALID_TYPES.includes(val as ValidJournalType);
}

export interface ReversalInputOptions {
  uid: string;
  date: string;
  reason: string;
}

export interface ReversalOriginalEntry {
  id: string;
  type?: string | null;
  date?: string | null;
  total_amount: number;
  description?: string | null;
  status?: string | null;
  source?: string | null;
  source_doc_id?: string | null;
  reverse_of?: string | null;
  reversed_by?: string | null;
  branch?: string | null;
  client_id?: string | null;
  client_name?: string | null;
  project_id?: string | null;
  project_name?: string | null;
  lines?: JournalLine[] | null;
  [key: string]: unknown;
}

export interface BuiltReversalEntry extends JournalEntry {
  reverse_of: string;
  reversal_reason: string;
}

/**
 * 확정 전표를 반대 분개로 취소하는 역분개 전표 데이터를 생성합니다.
 */
export function buildReversalEntry(
  original: ReversalOriginalEntry,
  options: ReversalInputOptions
): BuiltReversalEntry {
  if (!original.id) {
    throw new Error('원전표 ID가 필요합니다.');
  }

  if (original.source === 'REVERSAL') {
    throw new Error('역분개 전표는 역분개할 수 없습니다.');
  }

  if (!original.lines || !Array.isArray(original.lines) || original.lines.length === 0) {
    throw new Error('전표 분개 줄(lines)이 비어 있습니다.');
  }

  const reversedLines: JournalLine[] = original.lines.map((line) => ({
    account_code: line.account_code,
    account_name: line.account_name ?? null,
    debit: Number(line.credit) || 0,
    credit: Number(line.debit) || 0,
    memo: line.memo ?? null,
  }));

  const baseDesc = (original.description || '').trim();
  const description = baseDesc ? `[역분개] ${baseDesc}` : '[역분개]';
  const entryType: ValidJournalType = isValidJournalType(original.type)
    ? original.type
    : 'MANUAL';

  const candidate = {
    type: entryType,
    date: options.date,
    total_amount: original.total_amount,
    description,
    status: 'POSTED' as const,
    client_id: original.client_id ?? null,
    client_name: original.client_name ?? null,
    project_id: original.project_id ?? null,
    project_name: original.project_name ?? null,
    branch: original.branch ?? null,
    source: 'REVERSAL',
    source_doc_id: original.id,
    lines: reversedLines,
    created_by: options.uid,
  };

  const parsed = JournalEntrySchema.parse(candidate);
  assertBalanced(parsed);

  return {
    ...parsed,
    reverse_of: original.id,
    reversal_reason: options.reason,
  };
}
