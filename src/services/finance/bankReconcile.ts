import { isStrictKstDate } from '@/lib/finance/strictDate';

export const MATCH_DATE_WINDOW_DAYS = 3;
export const CANDIDATE_QUERY_LIMIT = 500;
export const BANK_TX_PAGE_SIZE = 100;

export interface BankTxLike {
  id: string; accountId?: string | null; date_ymd?: string | null; amount?: number; type?: string;
  journal_id?: string | null; reconcile_status?: string | null; match_kind?: string | null;
}
export interface JournalLineLike {
  account_code?: string; debit?: number; credit?: number; bank_account_id?: string | null;
}
export interface JournalLike {
  id: string; status?: string; date?: string; description?: string; total_amount?: number;
  lines?: JournalLineLike[] | null; reversed_by?: string | null; reverse_of?: string | null;
  source?: string | null; created_at?: unknown; branch_uid?: unknown;
}
export type CandidateKind = 'ACCOUNT' | 'LEGACY';
export interface Candidate {
  id: string; date: string; description: string; total_amount: number; status: string;
  kind: CandidateKind; dateDiffDays: number | null; created_at: string;
}

/** 입금은 +금액, 출금은 −금액. 금액이 정수 양수가 아니거나 type 이 낯설면 null */
export function txSignedAmount(tx: BankTxLike): number | null {
  const a = Number(tx.amount);
  if (!Number.isInteger(a) || a <= 0) return null;
  if (tx.type === 'DEPOSIT') return a;
  if (tx.type === 'WITHDRAWAL') return -a;
  return null;
}

export function txDateYmd(tx: BankTxLike): string | null {
  return typeof tx.date_ymd === 'string' && isStrictKstDate(tx.date_ymd) ? tx.date_ymd : null;
}

const utcDay = (ymd: string) => Date.UTC(+ymd.slice(0, 4), +ymd.slice(5, 7) - 1, +ymd.slice(8, 10));
export const diffDays = (a: string, b: string) => Math.round(Math.abs(utcDay(a) - utcDay(b)) / 86400000);
export const shiftYmd = (ymd: string, days: number) => new Date(utcDay(ymd) + days * 86400000).toISOString().slice(0, 10);

/** 103(보통예금) 줄 순액(차−대). 통장 거래 부호와 같아야 매칭 */
export function journalBankNet(lines?: JournalLineLike[] | null): number {
  return (lines ?? []).filter((l) => l.account_code === '103')
    .reduce((s, l) => s + (Number(l.debit) || 0) - (Number(l.credit) || 0), 0);
}

/** 101·103 줄에 저장된 계좌. 없으면 계좌 차원이 없는 레거시 전표 */
export function journalBankAccount(lines?: JournalLineLike[] | null): string | null {
  const hit = (lines ?? []).find((l) => (l.account_code === '103' || l.account_code === '101') && l.bank_account_id);
  return hit?.bank_account_id ?? null;
}

/** 대사 대상은 확정(POSTED·APPROVED)·미역분개 전표만 — DRAFT 는 제외(REVIEW #4) */
export function isConfirmedJournal(j: JournalLike): boolean {
  return (j.status === 'POSTED' || j.status === 'APPROVED') && !j.reversed_by && !j.reverse_of && j.source !== 'REVERSAL';
}

export function classifyJournal(j: JournalLike, tx: BankTxLike, windowed: boolean): Candidate | null {
  const signed = txSignedAmount(tx);
  if (signed === null || !isConfirmedJournal(j) || journalBankNet(j.lines) !== signed) return null;
  const acct = journalBankAccount(j.lines);
  if (acct && acct !== tx.accountId) return null;
  const txYmd = txDateYmd(tx);
  const dateDiffDays = txYmd && j.date && isStrictKstDate(j.date) ? diffDays(txYmd, j.date) : null;
  if (windowed && txYmd && (dateDiffDays === null || dateDiffDays > MATCH_DATE_WINDOW_DAYS)) return null;
  return {
    id: j.id, date: j.date ?? '', description: j.description ?? '', total_amount: Number(j.total_amount) || 0,
    status: j.status ?? '', kind: acct ? 'ACCOUNT' : 'LEGACY', dateDiffDays,
    created_at: typeof j.created_at === 'string' ? j.created_at : '',
  };
}

const byRank = (a: Candidate, b: Candidate) =>
  (a.dateDiffDays ?? 99999) - (b.dateDiffDays ?? 99999) || a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id);

/** 계좌 일치 후보만 자동 제안 대상. 1개면 suggested, 2개 이상이면 ambiguous(자동 선택 금지). 레거시는 수동 확인 */
export function rankCandidates(list: Candidate[]) {
  const unique = [...new Map(list.map((c) => [c.id, c])).values()].sort(byRank);
  const candidates = unique.filter((c) => c.kind === 'ACCOUNT');
  return {
    candidates, manualCandidates: unique.filter((c) => c.kind === 'LEGACY'),
    suggested: candidates.length === 1, ambiguous: candidates.length >= 2,
  };
}
