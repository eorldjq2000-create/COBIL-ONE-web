import type { ChangeEvent } from 'react'
import { toast } from 'sonner'
import { parseExcelFile } from '@/lib/excelUtils'
import { DEFAULT_ACCOUNTS } from '@/lib/defaultAccounts'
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
  uploadJournalEntries: (entries: any[]) => Promise<boolean>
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

export function buildJournalUploadEntries(rows: SpreadsheetRow[]) {
  const groups = new Map<string, JournalUploadEntryPayload>()
  for (const row of rows) {
    const date = toText(row['날짜'] ?? row.date)
    const description = toText(row['적요'] ?? row.description)
    const accountName = toText(row['계정과목'] ?? row.account_name)
    const debit = Math.round(toNumber(row['차변금액'] ?? row.debit))
    const credit = Math.round(toNumber(row['대변금액'] ?? row.credit))
    const clientName = toText(row['거래처'] ?? row.client_name)
    const projectName = toText(row['프로젝트'] ?? row.project_name)
    const rawAccountCode = toText(row['계정코드'] ?? row.account_code)

    if (!date || !description || !accountName) continue
    // 한 줄은 차변 또는 대변 중 하나만 0보다 커야 함
    if (!((debit > 0 && credit === 0) || (credit > 0 && debit === 0))) continue

    let accountCode = rawAccountCode
    if (!accountCode) {
      const matched = DEFAULT_ACCOUNTS.find(
        (a) => a.name === accountName || a.code === accountName
      )
      accountCode = matched?.code || accountName.slice(0, 20) || '999'
    }
    accountCode = accountCode.slice(0, 20)

    const key = `${date}_${description}`
    const group = groups.get(key) || {
      date,
      description,
      type: 'MANUAL' as const,
      status: 'POSTED' as const,
      total_amount: 0,
      client_name: clientName || undefined,
      project_name: projectName || undefined,
      lines: [],
    }

    group.lines.push({
      account_code: accountCode,
      account_name: accountName,
      debit,
      credit,
      memo: description,
    })

    if (clientName && !group.client_name) group.client_name = clientName
    if (projectName && !group.project_name) group.project_name = projectName
    groups.set(key, group)
  }

  const validEntries: JournalUploadEntryPayload[] = []
  let errorCount = 0
  for (const entry of groups.values()) {
    const debitTotal = entry.lines.reduce((total, line) => total + line.debit, 0)
    const creditTotal = entry.lines.reduce((total, line) => total + line.credit, 0)
    if (debitTotal === creditTotal && debitTotal > 0 && entry.lines.length >= 2) {
      entry.total_amount = debitTotal
      validEntries.push(entry)
    } else {
      errorCount += 1
    }
  }
  return { validEntries, errorCount }
}

function toText(value: unknown) { return String(value || '').trim() }
function toNumber(value: unknown) { return Number(value) || 0 }
