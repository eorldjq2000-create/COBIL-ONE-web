import { safeCell } from '@/lib/excel/safeCell';
import type { FilingRow, AcquireFilingRow, LoseFilingRow } from './filingRows.logic';
import { type HrFilingProfile, validateHrFilingProfile } from './filingColumns';

export interface FilingCsvOptions {
  rejectOnMissing?: boolean;
}

export function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return '';
  }
  const guarded = safeCell(String(value));
  let str = typeof guarded === 'string' ? guarded : String(guarded);

  const hasComma = str.includes(',');
  const hasQuote = str.includes('"');
  const hasNewline = str.includes('\n') || str.includes('\r');

  if (hasQuote) {
    str = str.replace(/"/g, '""');
  }

  if (hasComma || hasQuote || hasNewline) {
    return `"${str}"`;
  }
  return str;
}

const ACQUIRE_CSV_HEADERS = [
  '성명',
  '주민등록번호',
  '취득일',
  '보수월액',
  '국민연금',
  '건강보험',
  '고용보험',
  '산재보험',
  '취득사유코드',
];

const LOSE_CSV_HEADERS = [
  '성명',
  '주민등록번호',
  '상실일',
  '상실사유코드',
];

function formatAcquireRow(row: AcquireFilingRow): string[] {
  return [
    row.성명,
    '', // T3: 주민등록번호 항상 공란
    row.취득일,
    row.보수월액 != null ? String(row.보수월액) : '',
    row.국민연금,
    row.건강보험,
    row.고용보험,
    row.산재보험,
    row.사유코드,
  ];
}

function formatLoseRow(row: LoseFilingRow): string[] {
  return [
    row.성명,
    '', // T3: 주민등록번호 항상 공란
    row.상실일,
    row.상실사유코드,
  ];
}

export function generateFilingCsv(
  rows: FilingRow[],
  profile?: HrFilingProfile | null,
  options?: FilingCsvOptions
): string {
  if (profile !== undefined) {
    validateHrFilingProfile(profile);
  }

  if (options?.rejectOnMissing) {
    const hasMissing = rows.some((r) => r.missing && r.missing.length > 0);
    if (hasMissing) {
      throw new Error('보수월액 등 필수 정보가 누락되어 CSV 생성이 거부되었습니다.');
    }
  }

  const isAllLose = rows.length > 0 && rows.every((r) => r.type === 'LOSE');
  const headers = isAllLose ? LOSE_CSV_HEADERS : ACQUIRE_CSV_HEADERS;

  const lines: string[] = [
    headers.map(escapeCsvCell).join(','),
  ];

  for (const row of rows) {
    let cells: string[];
    if (row.type === 'LOSE') {
      cells = formatLoseRow(row);
    } else {
      cells = formatAcquireRow(row);
    }
    lines.push(cells.map(escapeCsvCell).join(','));
  }

  // BOM for Excel UTF-8 recognition
  const BOM = '\uFEFF';
  return BOM + lines.join('\r\n');
}
