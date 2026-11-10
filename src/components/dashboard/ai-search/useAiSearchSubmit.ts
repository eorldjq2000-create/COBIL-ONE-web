import { toast } from 'sonner'
import type { DashboardShortcut } from '@/app/[lang]/dashboard/components/dashboardTypes'
import { getAccessToken } from '@/lib/v2/auth'

type AiMode = 'off' | 'basic' | 'advanced'
type ExcelRow = Record<string, unknown>

interface UseAiSearchSubmitOptions {
  searchQuery: string
  aiMode: AiMode
  isAiActive: boolean
  isGenerating: boolean
  isContextProcessing: boolean
  systemPrompt: string
  appUser: { company_code?: string | null; uid?: string | null } | null | undefined
  excelData: ExcelRow[]
  excelFileName: string
  matchedShortcuts: DashboardShortcut[]
  setResponse: (response: string) => void
  setIsGenerating: (isGenerating: boolean) => void
  buildAiContext: (query: string) => Promise<string>
  askLocalAi: (prompt: string, systemPrompt?: string) => Promise<void>
  onShortcutClick: (shortcut: DashboardShortcut) => void
}

let lastQuery = ''
let lastIdemKey = ''

function getIdempotencyKey(query: string): string {
  if (query === lastQuery && lastIdemKey) {
    return lastIdemKey
  }
  lastQuery = query
  lastIdemKey = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `idem-${Date.now()}`
  return lastIdemKey
}

export function useAiSearchSubmit(options: UseAiSearchSubmitOptions) {
  return async () => {
    const { searchQuery, isAiActive, isGenerating, isContextProcessing, matchedShortcuts, onShortcutClick } = options
    if (!searchQuery.trim()) return
    if (isGenerating || isContextProcessing) { toast.warning('현재 답변을 생성 중입니다. 잠시만 기다려주세요.'); return }
    if (!isAiActive) { if (matchedShortcuts.length > 0) onShortcutClick(matchedShortcuts[0]); return }

    options.setResponse('')
    const ragContext = await options.buildAiContext(searchQuery)
    const excelContext = buildExcelContext(options.excelData, options.excelFileName)
    const prompt = `${options.systemPrompt}\n\n${ragContext}${excelContext}`
    if (options.aiMode !== 'advanced') { await options.askLocalAi(searchQuery, prompt); return }

    options.setIsGenerating(true)
    const companyId = options.appUser?.company_code || 'COMP_01'
    const idemKey = getIdempotencyKey(searchQuery)

    try {
      const token = await getAccessToken().catch(() => null)
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'Idempotency-Key': idemKey,
        'x-company-id': companyId,
      }
      if (token) headers['Authorization'] = `Bearer ${token}`

      const combinedPrompt = excelContext ? `${searchQuery}\n\n${excelContext}` : searchQuery
      const response = await fetch('/api/v2/ai/execute', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          purpose: 'SUMMARY',
          model: 'gemini-1.5-pro',
          prompt: combinedPrompt.slice(0, 10000),
        }),
      })

      if (!response.ok) {
        const errorPayload = await response.json().catch(() => ({}))
        throw new Error(errorPayload.error || 'Failed to fetch advanced AI')
      }

      const data = await response.json()
      const reply = data.reply || data.content || ''
      options.setResponse(reply)
    } catch (error) {
      console.error(error)
      options.setResponse(error instanceof Error ? error.message : '고급 AI 답변 생성 중 오류가 발생했습니다.')
    } finally {
      options.setIsGenerating(false)
    }
  }
}

function buildExcelContext(excelData: ExcelRow[], fileName: string) {
  if (excelData.length === 0) return ''
  const columns = Object.keys(excelData[0] || {})
  return `\n\n--- [첨부 엑셀 파일 정밀 정보] ---\n파일명: ${fileName}\n총 데이터 건수: ${excelData.length}건\n컬럼 목록: [${columns.join(', ')}]\n샘플 데이터(5건): ${JSON.stringify(excelData.slice(0, 5))}\n\n요청: 사용자가 이 엑셀 데이터의 정리 및 분석을 요구했습니다. 상위 품목/항목 수량 및 데이터를 1), 2), 3) 순서로 명확하게 요약 정리해서 정돈된 리포트 형태로 답변을 작성하세요.`
}
