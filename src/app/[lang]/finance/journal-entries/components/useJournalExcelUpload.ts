import type { ChangeEvent } from 'react';
import { toast } from 'sonner';
import { parseExcelFile } from '@/lib/excelUtils';
import { parseJournalRows } from '@/lib/finance/journalExcelParser';
import { ACCOUNT_CHART } from '@/lib/finance/accountChart';
import type { SpreadsheetRow } from './types';
import { loadJournalInitialData } from '@/lib/finance/journalInitialData';

export interface JournalUploadLine {
  account_code: string;
  account_name?: string;
  debit: number;
  credit: number;
  memo?: string;
}

export interface JournalUploadEntryPayload {
  date: string;
  description: string;
  type: 'MANUAL';
  status: 'POSTED';
  total_amount: number;
  client_name?: string;
  project_name?: string;
  lines: JournalUploadLine[];
}

interface UseJournalExcelUploadOptions {
  uploadJournalEntries: (entries: any[], origin?: string | { origin?: string }) => Promise<boolean>;
  knownCodes?: string[] | Set<string>;
}

async function loadKnownCodes(): Promise<Set<string>> {
  try {
    const data = await loadJournalInitialData();
    if (data) {
      if (Array.isArray(data?.accounts)) {
        const codes = data.accounts
          .filter((a: any) => a && a.active !== false && a.code)
          .map((a: any) => String(a.code).trim());
        if (codes.length > 0) return new Set(codes);
      }
    }
  } catch (err) {
    console.error('Failed to load accounts from initial-data:', err);
  }
  return new Set(ACCOUNT_CHART.map((a) => a.code));
}

export function useJournalExcelUpload({ uploadJournalEntries, knownCodes }: UseJournalExcelUploadOptions) {
  return async (event: ChangeEvent<HTMLInputElement>) => {
    try {
      const rows = (await parseExcelFile(event)) as SpreadsheetRow[];
      if (!rows?.length) {
        toast.error('업로드할 데이터가 없습니다.');
        return;
      }
      const codes = knownCodes ? (knownCodes instanceof Set ? knownCodes : new Set(knownCodes)) : await loadKnownCodes();
      const { validEntries, errorCount } = buildJournalUploadEntries(rows, codes);
      if (errorCount > 0) toast.warning(`${errorCount}건의 전표는 차대변 합계 불일치 또는 금액 누락으로 제외되었습니다.`);
      if (validEntries.length > 0) await uploadJournalEntries(validEntries, 'excel');
      else toast.error('유효한 전표 데이터(차대변 일치)를 찾을 수 없습니다.');
    } catch (error) {
      console.error(error);
      toast.error('엑셀 파일 파싱 중 오류가 발생했습니다.');
    }
  };
}

export function buildJournalUploadEntries(rows: SpreadsheetRow[], knownCodes?: string[] | Set<string>) {
  const codes = knownCodes || new Set(ACCOUNT_CHART.map((a) => a.code));
  const { entries, errors } = parseJournalRows(rows, { defaultStatus: 'POSTED', knownCodes: codes });
  const validEntries = entries as JournalUploadEntryPayload[];
  const errorCount = errors.length;
  return { validEntries, errorCount, errors };
}
