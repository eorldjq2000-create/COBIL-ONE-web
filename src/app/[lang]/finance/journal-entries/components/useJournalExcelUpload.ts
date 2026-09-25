import type { ChangeEvent } from 'react'
import { toast } from 'sonner'
import { parseExcelFile } from '@/lib/excelUtils'
import { parseJournalRows, type ParsedJournalEntry } from '@/lib/finance/journalExcelParser'
import type { SpreadsheetRow } from './types'

export interface JournalUploadLine {
  account_code: string
  account_name?: string
  debit: number
  credit: number
  memo?: string
}

export interface JournalUploadEntryPayload {
  date: string
  description: string
  type: 'MANUAL'
  status: 'POSTED'
  total_amount: number
  client_name?: string
  project_name?: string
  lines: JournalUploadLine[]
}

interface UseJournalExcelUploadOptions {
  uploadJournalEntries: (entries: any[], origin?: string | { origin?: string }) => Promise<boolean>
}

export function useJournalExcelUpload({ uploadJournalEntries }: UseJournalExcelUploadOptions) {
  return async (event: ChangeEvent<HTMLInputElement>) => {
    try {
      const rows = await parseExcelFile(event) as SpreadsheetRow[]
      if (!rows?.length) {
        toast.error('업로드할 데이터가 없습니다.')
        return
      }
      const { validEntries, errorCount } = buildJournalUploadEntries(rows)
      if (errorCount > 0) toast.warning(`${errorCount}건의 전표는 차대변 합계 불일치 또는 금액 누락으로 제외되었습니다.`)
      if (validEntries.length > 0) await uploadJournalEntries(validEntries, 'excel')
      else toast.error('유효한 전표 데이터(차대변 일치)를 찾을 수 없습니다.')
    } catch (error) {
      console.error(error)
      toast.error('엑셀 파일 파싱 중 오류가 발생했습니다.')
    }
  }
}

export function buildJournalUploadEntries(rows: SpreadsheetRow[]) {
  const { entries, errors } = parseJournalRows(rows, { defaultStatus: 'POSTED' })
  const validEntries = entries as JournalUploadEntryPayload[]
  const errorCount = errors.length
  return { validEntries, errorCount, errors }
}
