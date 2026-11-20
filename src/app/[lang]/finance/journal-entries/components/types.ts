export type JournalSortOrder = 'asc' | 'desc'

export interface JournalFilters {
  startDate: string
  endDate: string
  isRecentWeek: boolean
  keyword: string
  monthInput: string
  sortOrder: JournalSortOrder
}

export interface JournalLine {
  account_name?: string
  account_code?: string
  debit?: number
  credit?: number
}

export interface JournalEntry {
  id: string
  date?: string
  type?: string
  status?: 'DRAFT' | 'PENDING' | 'POSTED' | 'REJECTED' | string
  row_version?: string
  description?: string
  lines?: JournalLine[]
  total_amount?: number
  client_name?: string
  project_name?: string
  creator_name?: string
  reverse_of?: string | null
  reversed_by?: string | null
  reversed_at?: string | null
  source?: string | null
}

export interface JournalUploadEntry {
  date: string
  description: string
  lines: Required<Pick<JournalLine, 'account_name' | 'debit' | 'credit'>>[]
  client_name: string
}

export type SpreadsheetRow = Record<string, unknown>
