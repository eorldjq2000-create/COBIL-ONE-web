import type { ChangeEvent } from 'react'
import { toast } from 'sonner'
import { parseExcelFile } from '@/lib/excelUtils'
import type { JournalUploadEntry, SpreadsheetRow } from './types'

interface UseJournalExcelUploadOptions {
  uploadJournalEntries: (entries: JournalUploadEntry[]) => Promise<boolean>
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
      if (validEntries.length > 0) await uploadJournalEntries(validEntries)
      else toast.error('유효한 전표 데이터(차대변 일치)를 찾을 수 없습니다.')
    } catch (error) {
      console.error(error)
      toast.error('엑셀 파일 파싱 중 오류가 발생했습니다.')
    }
  }
}

function buildJournalUploadEntries(rows: SpreadsheetRow[]) {
  const groups = new Map<string, JournalUploadEntry>()
  for (const row of rows) {
    const date = toText(row['날짜'] ?? row.date)
    const description = toText(row['적요'] ?? row.description)
    const accountName = toText(row['계정과목'] ?? row.account_name)
    const debit = toNumber(row['차변금액'] ?? row.debit)
    const credit = toNumber(row['대변금액'] ?? row.credit)
    const clientName = toText(row['거래처'] ?? row.client_name)
    if (!date || !description || !accountName || (debit <= 0 && credit <= 0)) continue
    const key = `${date}_${description}`
    const group = groups.get(key) || { date, description, lines: [], client_name: clientName }
    group.lines.push({ account_name: accountName, debit, credit })
    if (clientName && !group.client_name) group.client_name = clientName
    groups.set(key, group)
  }
  const validEntries: JournalUploadEntry[] = []
  let errorCount = 0
  for (const entry of groups.values()) {
    const debitTotal = entry.lines.reduce((total, line) => total + line.debit, 0)
    const creditTotal = entry.lines.reduce((total, line) => total + line.credit, 0)
    if (debitTotal === creditTotal && debitTotal > 0) validEntries.push(entry)
    else errorCount += 1
  }
  return { validEntries, errorCount }
}

function toText(value: unknown) { return String(value || '').trim() }
function toNumber(value: unknown) { return Number(value) || 0 }
