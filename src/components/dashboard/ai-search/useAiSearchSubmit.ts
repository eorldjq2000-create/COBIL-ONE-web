import { toast } from 'sonner'
import type { DashboardShortcut } from '@/app/[lang]/dashboard/components/dashboardTypes'
import { apiFetch } from '@/lib/apiClient'
import { extractFirstUrl, buildWebContext } from './aiSearchUrl.logic'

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

export function useAiSearchSubmit(options: UseAiSearchSubmitOptions) {
  return async () => {
    const { searchQuery, isAiActive, isGenerating, isContextProcessing, matchedShortcuts, onShortcutClick } = options
    if (!searchQuery.trim()) return
    if (isGenerating || isContextProcessing) { toast.warning('현재 답변을 생성 중입니다. 잠시만 기다려주세요.'); return }
    if (!isAiActive) { if (matchedShortcuts.length > 0) onShortcutClick(matchedShortcuts[0]); return }

    options.setResponse('')
    const ragContext = await options.buildAiContext(searchQuery)
    let webContext = ''
    const url = extractFirstUrl(searchQuery)
    if (url) {
      try {
        const scrapeRes = await apiFetch('/api/ai/scrape', {
          method: 'POST',
          body: JSON.stringify({ url }),
        })
        if (scrapeRes.ok) {
          const scrapeData = await scrapeRes.json()
          if (typeof scrapeData?.markdown === 'string') {
            webContext = buildWebContext(url, scrapeData.markdown)
          } else {
            toast.warning('웹페이지를 읽지 못해 질문만으로 답변합니다.')
          }
        } else {
          toast.warning('웹페이지를 읽지 못해 질문만으로 답변합니다.')
        }
      } catch {
        toast.warning('웹페이지를 읽지 못해 질문만으로 답변합니다.')
      }
    }
    const excelContext = buildExcelContext(options.excelData, options.excelFileName)
    const prompt = `${options.systemPrompt}\n\n${ragContext}${webContext}${excelContext}`
    if (options.aiMode !== 'advanced') { await options.askLocalAi(searchQuery, prompt); return }

    options.setIsGenerating(true)
    try {
      const response = await fetch('/api/ai/advanced', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: searchQuery, systemPrompt: `${prompt}\n\n[모드: 고급 AI]\n당신은 사용자의 실질적인 업무를 돕는 똑부러지고 싹싹한 직원 같은 클라우드 기반 고급 비서입니다. 무미건조한 로봇 말투가 아닌, 센스 있고 싹싹하게 일 잘하는 부하 직원처럼 긍정적이고 능동적인 태도로 답변하세요.`, company_code: options.appUser?.company_code, uid: options.appUser?.uid }) })
      if (!response.ok) { const errorPayload = await response.json(); throw new Error(errorPayload.error || 'Failed to fetch advanced AI') }
      const reader = response.body?.getReader()
      if (!reader) return
      const decoder = new TextDecoder()
      let fullText = ''
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        fullText += decoder.decode(value, { stream: true })
        options.setResponse(fullText)
      }
    } catch (error) {
      console.error(error)
      options.setResponse(error instanceof Error ? error.message : '고급 AI 답변 생성 중 오류가 발생했습니다.')
    } finally { options.setIsGenerating(false) }
  }
}

function buildExcelContext(excelData: ExcelRow[], fileName: string) {
  if (excelData.length === 0) return ''
  const columns = Object.keys(excelData[0] || {})
  return `\n\n--- [첨부 엑셀 파일 정밀 정보] ---\n파일명: ${fileName}\n총 데이터 건수: ${excelData.length}건\n컬럼 목록: [${columns.join(', ')}]\n샘플 데이터(5건): ${JSON.stringify(excelData.slice(0, 5))}\n\n요청: 사용자가 이 엑셀 데이터의 정리 및 분석을 요구했습니다. 상위 품목/항목 수량 및 데이터를 1), 2), 3) 순서로 명확하게 요약 정리해서 정돈된 리포트 형태로 답변을 작성하세요.`
}
