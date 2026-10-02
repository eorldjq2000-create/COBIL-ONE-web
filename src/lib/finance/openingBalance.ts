import { findAccount } from './accountChart';
import {
  JournalEntrySchema,
  assertBalanced,
  type JournalEntry,
  type JournalLine,
} from '@/validators/journalEntry.schema';

export interface OpeningBalanceInputLine {
  account_code: string;
  account_name?: string | null;
  debit?: number;
  credit?: number;
  memo?: string | null;
}

export interface BuildOpeningBalanceOptions {
  baseDate: string;
  lines: OpeningBalanceInputLine[];
  uid?: string | null;
}

export interface BuiltOpeningBalanceEntry extends JournalEntry {
  balancing_amount: number;
  balancing_side: 'debit' | 'credit' | null;
}

interface TempLine {
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
  memo: string | null;
}

function aggregateLines(inputLines: OpeningBalanceInputLine[]): TempLine[] {
  const accountMap = new Map<string, TempLine>();

  for (const rawLine of inputLines) {
    const code = String(rawLine.account_code || '').trim();
    if (!code) continue;

    const account = findAccount(code);
    if (!account) {
      throw new Error(`계정표에 없는 계정 코드입니다: ${code}`);
    }

    const debit = Math.trunc(Number(rawLine.debit) || 0);
    const credit = Math.trunc(Number(rawLine.credit) || 0);

    if (debit < 0 || credit < 0) {
      throw new Error('차변 및 대변 금액은 0 이상의 정수여야 합니다.');
    }

    const existing = accountMap.get(code);
    if (!existing) {
      accountMap.set(code, {
        account_code: code,
        account_name: account.name,
        debit,
        credit,
        memo: rawLine.memo || null,
      });
    } else {
      existing.debit += debit;
      existing.credit += credit;
      if (!existing.memo && rawLine.memo) {
        existing.memo = rawLine.memo;
      }
    }
  }

  const result: TempLine[] = [];
  for (const item of accountMap.values()) {
    const net = item.debit - item.credit;
    if (net > 0) {
      result.push({ ...item, debit: net, credit: 0 });
    } else if (net < 0) {
      result.push({ ...item, debit: 0, credit: Math.abs(net) });
    }
    // net === 0 이면 0줄 제거 (결과에 추가 안 함)
  }

  return result;
}

/**
 * 기초잔액 이관 전표 빌더 (순수 함수)
 * - 같은 계정 합치기, 0줄 제거, 계정표 검증
 * - 차대 불일치 시 차액을 375 이월이익잉여금 계정으로 흡수
 */
export function buildOpeningBalanceEntry(
  options: BuildOpeningBalanceOptions
): BuiltOpeningBalanceEntry {
  const { baseDate, lines: rawLines, uid } = options;

  if (!baseDate || !/^\d{4}-\d{2}-\d{2}$/.test(baseDate)) {
    throw new Error('유효한 기준일자(YYYY-MM-DD)가 필요합니다.');
  }

  if (!rawLines || !Array.isArray(rawLines) || rawLines.length === 0) {
    throw new Error('기초잔액 분개 데이터가 비어 있습니다.');
  }

  let lines = aggregateLines(rawLines);

  const initialSumDebit = lines.reduce((acc, l) => acc + l.debit, 0);
  const initialSumCredit = lines.reduce((acc, l) => acc + l.credit, 0);

  let balancingAmount = 0;
  let balancingSide: 'debit' | 'credit' | null = null;

  if (initialSumDebit !== initialSumCredit) {
    if (initialSumDebit > initialSumCredit) {
      balancingAmount = initialSumDebit - initialSumCredit;
      balancingSide = 'credit';
      // 차변이 크면 375 대변으로 차액 흡수
      const line375: OpeningBalanceInputLine = {
        account_code: '375',
        credit: balancingAmount,
      };
      lines = aggregateLines([...lines, line375]);
    } else {
      balancingAmount = initialSumCredit - initialSumDebit;
      balancingSide = 'debit';
      // 대변이 크면 375 차변으로 차액 흡수
      const line375: OpeningBalanceInputLine = {
        account_code: '375',
        debit: balancingAmount,
      };
      lines = aggregateLines([...lines, line375]);
    }
  }

  if (lines.length === 0) {
    throw new Error('모든 분개 줄의 금액이 0원입니다.');
  }

  const finalSumDebit = lines.reduce((acc, l) => acc + l.debit, 0);
  const finalSumCredit = lines.reduce((acc, l) => acc + l.credit, 0);

  const journalLines: JournalLine[] = lines.map((l) => ({
    account_code: l.account_code,
    account_name: l.account_name,
    debit: l.debit,
    credit: l.credit,
    memo: l.memo || null,
  }));

  const rawEntry = {
    date: baseDate,
    entry_date: baseDate,
    type: 'MANUAL',
    status: 'POSTED',
    source: 'OPENING',
    description: `[기초잔액] ${baseDate} 이관`,
    category: '기초잔액',
    total_amount: finalSumDebit,
    lines: journalLines,
    created_by: uid || null,
  };

  const parsed = JournalEntrySchema.parse(rawEntry);
  assertBalanced(parsed);

  return {
    ...parsed,
    balancing_amount: balancingAmount,
    balancing_side: balancingSide,
  };
}
