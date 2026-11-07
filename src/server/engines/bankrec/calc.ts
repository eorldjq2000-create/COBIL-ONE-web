import { isStrictKstDate } from '@/lib/finance/strictDate';

export interface BankInput {
  id: string;
  bankAccountId: string;
  date: string;
  amount: string;
  summary: string;
}

export interface MatchCandidate {
  id: string;
  lineId: string;
  openItemId: string | null;
  bankAccountId: string | null;
  date: string;
  amount: string;
  description: string;
}

export const MAX_KRW = BigInt('9223372036854775807');
export const DATE_WINDOW_DAYS = 3;

export function signedKrw(value: string): bigint {
  if (!/^-?\d+$/.test(value)) throw new Error('INVALID_KRW');
  const amount = BigInt(value);
  // 대사 금액은 양수 bigint이므로 최솟값의 절댓값도 표현 가능한 범위로 제한한다.
  if (amount > MAX_KRW || amount < -MAX_KRW) throw new Error('KRW_OUT_OF_RANGE');
  return amount;
}

// 출처: src/services/finance/bankReconcile.ts:39-40 (KST 회계일 간 일수).
function dateDifference(a: string, b: string): number {
  return Math.abs(Date.parse(`${a}T00:00:00+09:00`) - Date.parse(`${b}T00:00:00+09:00`)) / 86400000;
}

// 출처: src/services/finance/bankReconcile.ts:59-74. 원화 비교만 bigint로 이식.
// POSTED/역분개 제외는 입력을 읽는 SQL에서 검증한다.
export function classifyCandidate(tx: BankInput, candidate: MatchCandidate, windowed = true) {
  const exactDate = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && isStrictKstDate(value);
  if (!exactDate(tx.date) || !exactDate(candidate.date)) return null;
  const amount = signedKrw(tx.amount);
  if (amount === BigInt(0) || signedKrw(candidate.amount) !== amount) return null;
  if (candidate.bankAccountId && candidate.bankAccountId !== tx.bankAccountId) return null;
  const dateDiffDays = dateDifference(tx.date, candidate.date);
  if (windowed && dateDiffDays > DATE_WINDOW_DAYS) return null;
  return { ...candidate, kind: candidate.bankAccountId ? 'ACCOUNT' as const : 'LEGACY' as const, dateDiffDays };
}

const normalize = (value: string) => value.normalize('NFKC').toLowerCase().replace(/\s+/gu, '');

function summaryMatches(tx: BankInput, candidate: MatchCandidate): boolean {
  const a = normalize(tx.summary);
  const b = normalize(candidate.description);
  return !a || !b || a.includes(b) || b.includes(a);
}

// 출처: src/services/finance/bankReconcile.ts:77-90. 복수 후보는 자동 선택하지 않는다.
// 거래끼리 같은 분개선을 공유하는 경우에도 임의의 순서로 선택하지 않는다.
export function planMatches(inputs: BankInput[], candidates: MatchCandidate[]) {
  const transactions = [...new Map(inputs.map((tx) => [tx.id, tx])).values()];
  const unique = [...new Map(candidates.map((candidate) => [candidate.id, candidate])).values()];
  const choices = transactions.map((tx) => ({ tx, candidates: unique.filter((candidate) => {
    const classified = classifyCandidate(tx, candidate);
    return classified?.kind === 'ACCOUNT' && summaryMatches(tx, candidate);
  }) }));
  const usage = new Map<string, number>();
  for (const choice of choices) {
    for (const lineId of new Set(choice.candidates.map((candidate) => candidate.lineId))) {
      usage.set(lineId, (usage.get(lineId) ?? 0) + 1);
    }
  }
  const matches = choices.flatMap(({ tx, candidates: options }) => {
    if (options.length !== 1 || usage.get(options[0].lineId) !== 1) return [];
    const amount = signedKrw(tx.amount);
    return [{ transactionId: tx.id, candidate: options[0], amount: (amount < BigInt(0) ? -amount : amount).toString() }];
  });
  return { matches, unmatched: transactions.length - matches.length };
}
