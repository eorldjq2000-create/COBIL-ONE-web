import { assertBalanced, type JournalLine } from '@/validators/journalEntry.schema';

export class FixedAssetJournalError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, code = 'FIXED_ASSET_JOURNAL_ERROR', status = 400) {
    super(message);
    this.name = 'FixedAssetJournalError';
    this.status = status;
    this.code = code;
  }
}

export function buildDepreciationLines(amount: number): JournalLine[] {
  if (
    typeof amount !== 'number' ||
    !Number.isSafeInteger(amount) ||
    amount <= 0
  ) {
    throw new FixedAssetJournalError(
      '감가상각액은 0보다 큰 안전한 정수여야 합니다.',
      'INVALID_DEPRECIATION_AMOUNT',
      400
    );
  }

  const lines: JournalLine[] = [
    {
      account_code: '818',
      account_name: '감가상각비',
      debit: amount,
      credit: 0,
      memo: '월 감가상각비 계상',
    },
    {
      account_code: '213',
      account_name: '감가상각누계액',
      debit: 0,
      credit: amount,
      memo: '월 감가상각누계액 적립',
    },
  ];

  try {
    assertBalanced({ lines, total_amount: amount });
  } catch (err: any) {
    throw new FixedAssetJournalError(
      err?.message || '감가상각 전표 분개 차대 불일치',
      'UNBALANCED_JOURNAL',
      400
    );
  }

  return lines;
}

export interface DisposalLinesInput {
  cost: number;
  accumulated: number;
  proceeds: number;
}

export function buildDisposalLines(input: DisposalLinesInput): JournalLine[] {
  const { cost, accumulated, proceeds } = input;

  if (
    typeof cost !== 'number' ||
    !Number.isSafeInteger(cost) ||
    cost <= 0
  ) {
    throw new FixedAssetJournalError(
      '취득원가는 0보다 큰 정수여야 합니다.',
      'INVALID_DISPOSAL_COST',
      400
    );
  }

  if (
    typeof accumulated !== 'number' ||
    !Number.isSafeInteger(accumulated) ||
    accumulated < 0
  ) {
    throw new FixedAssetJournalError(
      '감가상각누계액은 0 이상의 정수여야 합니다.',
      'INVALID_DISPOSAL_ACCUMULATED',
      400
    );
  }

  if (accumulated > cost) {
    throw new FixedAssetJournalError(
      '감가상각누계액은 취득원가를 초과할 수 없습니다.',
      'ACCUMULATED_EXCEEDS_COST',
      400
    );
  }

  if (
    typeof proceeds !== 'number' ||
    !Number.isSafeInteger(proceeds) ||
    proceeds < 0
  ) {
    throw new FixedAssetJournalError(
      '처분대금은 0 이상의 정수여야 합니다.',
      'INVALID_DISPOSAL_PROCEEDS',
      400
    );
  }

  const bookValue = cost - accumulated;
  const gainOrLoss = proceeds - bookValue;
  const lines: JournalLine[] = [];

  // 1. 차변: 감가상각누계액 제거 (213)
  if (accumulated > 0) {
    lines.push({
      account_code: '213',
      account_name: '감가상각누계액',
      debit: accumulated,
      credit: 0,
      memo: '유형자산 처분 감가상각누계액 제거',
    });
  }

  // 2. 차변: 처분대금 수취 (103 보통예금)
  if (proceeds > 0) {
    lines.push({
      account_code: '103',
      account_name: '보통예금',
      debit: proceeds,
      credit: 0,
      memo: '유형자산 처분대금 입금',
    });
  }

  // 3. 차변: 처분손실 발생 (954 유형자산처분손실)
  if (gainOrLoss < 0) {
    lines.push({
      account_code: '954',
      account_name: '유형자산처분손실',
      debit: -gainOrLoss,
      credit: 0,
      memo: '유형자산 처분손실 계상',
    });
  }

  // 4. 대변: 비품 원가 제거 (212)
  if (cost > 0) {
    lines.push({
      account_code: '212',
      account_name: '비품',
      debit: 0,
      credit: cost,
      memo: '유형자산 처분 장부제거',
    });
  }

  // 5. 대변: 처분이익 발생 (914 유형자산처분이익)
  if (gainOrLoss > 0) {
    lines.push({
      account_code: '914',
      account_name: '유형자산처분이익',
      debit: 0,
      credit: gainOrLoss,
      memo: '유형자산 처분이익 계상',
    });
  }

  const totalDebit = lines.reduce((sum, line) => sum + line.debit, 0);
  const totalCredit = lines.reduce((sum, line) => sum + line.credit, 0);

  if (totalDebit !== totalCredit || totalDebit <= 0) {
    throw new FixedAssetJournalError(
      `처분 전표 차대 불일치: 차변 ${totalDebit} != 대변 ${totalCredit}`,
      'UNBALANCED_DISPOSAL_JOURNAL',
      400
    );
  }

  try {
    assertBalanced({ lines, total_amount: totalDebit });
  } catch (err: any) {
    throw new FixedAssetJournalError(
      err?.message || '처분 전표 검증 실패',
      'UNBALANCED_JOURNAL',
      400
    );
  }

  return lines;
}
