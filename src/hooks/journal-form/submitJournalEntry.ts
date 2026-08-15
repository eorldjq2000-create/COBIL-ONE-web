import { v4 as uuidv4 } from 'uuid'
import { AccountModel } from '@/lib/defaultAccounts'
import { ClientModel, ProjectModel } from './types'

export interface SubmitJournalParams {
  amount: number | ''
  accountCode: string
  accounts: AccountModel[]
  paymentMethod: string
  type: 'IN' | 'OUT'
  description: string
  clientId: string
  clients: ClientModel[]
  projectId: string
  projects: ProjectModel[]
  date: string
  isReceiptStored: boolean
  ocrFile?: File | null
  company_code?: string
  apiFetch: (url: string, init?: RequestInit) => Promise<Response>
  enqueueAction: (action: any) => Promise<void>
}

export async function executeJournalSubmit(params: SubmitJournalParams): Promise<void> {
  const {
    amount,
    accountCode,
    accounts,
    paymentMethod,
    type,
    description,
    clientId,
    clients,
    projectId,
    projects,
    date,
    isReceiptStored,
    ocrFile,
    company_code,
    apiFetch,
    enqueueAction
  } = params

  const selectedAccount = accounts.find(a => a.code === accountCode)
  const paymentAccount = accounts.find(a => a.code === paymentMethod)

  const lines = []
  const numericAmount = Number(amount)

  if (type === 'OUT') {
    lines.push({ account_code: accountCode, account_name: selectedAccount?.name, debit: numericAmount, credit: 0, memo: description })
    lines.push({ account_code: paymentMethod, account_name: paymentAccount?.name, debit: 0, credit: numericAmount, memo: description })
  } else {
    lines.push({ account_code: paymentMethod, account_name: paymentAccount?.name, debit: numericAmount, credit: 0, memo: description })
    lines.push({ account_code: accountCode, account_name: selectedAccount?.name, debit: 0, credit: numericAmount, memo: description })
  }

  const clientName = clients.find(c => c.id === clientId)?.client_name || ''
  const projectName = projects.find(p => p.id === projectId)?.project_name || ''

  const payload = {
    date,
    description,
    type: 'MANUAL',
    status: 'POSTED',
    lines,
    total_amount: numericAmount,
    client_id: clientId || null,
    client_name: clientName,
    project_id: projectId || null,
    project_name: projectName
  }

  // 오프라인 상태일 때는 이미지를 버리고 Option A(텍스트 전표) 큐로 강제 전환
  const finalIsReceiptStored = typeof navigator !== 'undefined' && navigator.onLine ? isReceiptStored : false

  if (ocrFile && finalIsReceiptStored) {
    // [옵션 B] OCR 텍스트 + 영수증 원본 이미지 저장 (100코인 과금 API 호출)
    const formData = new FormData()
    formData.append('file', ocrFile)
    formData.append('companyCode', company_code || '')
    formData.append('journalData', JSON.stringify(payload))

    const res = await apiFetch('/api/finance/journal/ocr-submit', {
      method: 'POST',
      headers: {
        'Idempotency-Key': uuidv4()
      },
      body: formData
    })

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}))
      throw new Error(errData.error || 'Failed to save journal entry with image')
    }
  } else {
    // [옵션 A] 일반 전표 로직 (이미지 버림, 0코인)
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      // 오프라인 큐 워커에 위임
      await enqueueAction({
        type: 'CREATE',
        collectionName: 'JournalEntries',
        data: payload
      })
    } else {
      const res = await apiFetch('/api/finance/journal-entries', {
        method: 'POST',
        headers: {
          'Idempotency-Key': uuidv4()
        },
        body: JSON.stringify(payload)
      })

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || 'Failed to save journal entry')
      }
    }
  }
}
