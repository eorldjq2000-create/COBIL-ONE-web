"use client"

import { useEffect, useMemo, useState, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'
import { toast } from 'sonner'
import { useExcelUploader } from '@/hooks/useExcelUploader'
import { useAiContextBuilder } from '@/hooks/useAiContextBuilder'
import { useAiSearchDownloads, useDownloadTriggers, usePermissionGuard } from '@/hooks/useAiSearchDownloads'
import { useLanguage } from '@/contexts/LanguageContext'
import type { AppUser } from '@/contexts/AuthContext'
import type { MascotMood } from '@/components/dashboard/Mascot3D'
import LocalAiResultView from '@/components/dashboard/LocalAiResultView'
import AiDownloadQuickAction from '@/components/dashboard/AiDownloadQuickAction'
import type { DashboardShortcut } from '@/app/[lang]/dashboard/components/dashboardTypes'
import { AiSearchHero } from './ai-search/AiSearchHero'
import { AiSearchInput } from './ai-search/AiSearchInput'
import { AiSearchShortcuts } from './ai-search/AiSearchShortcuts'
import { useAiSearchSubmit } from './ai-search/useAiSearchSubmit'
import { useDynamicSystemPrompt } from './ai-search/useDynamicSystemPrompt'
import { useFileDrop, isExcelFile } from './ai-search/useFileDrop'
import { useVoiceInput } from './ai-search/useVoiceInput'
import { v2AuthFetch } from '@/lib/v2/authFetch'

type AiMode = 'off' | 'basic' | 'advanced'
interface WarehouseList { id?: string; list_name?: string; branch_id?: string }
interface LocalAiState { isAiActive: boolean; isDownloading: boolean; progress: number; statusText: string; isSupported: boolean; isGenerating: boolean; setIsGenerating: (value: boolean) => void; response: string; setResponse: (value: string) => void; toggleAi: () => void; askLocalAi: (prompt: string, systemPrompt?: string) => Promise<void> }
interface AiSearchTabProps { weather: { temp: number; status: string; location: string } | null; isSearching: boolean; mascotDrag: { x: number; y: number }; dragContainerRef: RefObject<HTMLDivElement | null>; handlePointerDown: (event: PointerEvent<HTMLDivElement>) => void; handlePointerMove: (event: PointerEvent<HTMLDivElement>) => void; handlePointerUp: (event: PointerEvent<HTMLDivElement>) => void; mascotBubble: string; mascotMood: MascotMood; isDraggingMascot: boolean; fileInputRef: RefObject<HTMLInputElement | null>; searchQuery: string; setSearchQuery: (value: string) => void; matchedShortcuts: DashboardShortcut[]; handleShortcutClick: (shortcut: DashboardShortcut) => void; appUser: AppUser | null; localAi: LocalAiState; lists: WarehouseList[] }

export default function AiSearchTab(props: AiSearchTabProps) {
  const { weather, isSearching, mascotDrag, dragContainerRef, handlePointerDown, handlePointerMove, handlePointerUp, mascotBubble, mascotMood, isDraggingMascot, fileInputRef, searchQuery, setSearchQuery, matchedShortcuts, handleShortcutClick, appUser, localAi, lists } = props
  const { t } = useLanguage()
  const excelUploader = useExcelUploader()
  const contextBuilder = useAiContextBuilder()
  const { hasPermission, isHQAuth } = usePermissionGuard(appUser)
  const downloads = useAiSearchDownloads(appUser)
  const downloadTriggers = useDownloadTriggers(searchQuery, lists)
  const { isListening, startVoiceInput } = useVoiceInput(setSearchQuery)
  const [aiMode, setAiMode] = useState<AiMode>(localAi.isAiActive ? 'basic' : 'off')
  const [branches, setBranches] = useState<string[]>([])
  const dynamicSystemPrompt = useDynamicSystemPrompt(weather, appUser, branches)
  const fileDrop = useFileDrop({ parseExcelFile: excelUploader.parseExcelFile, setSearchQuery })
  const userBranch = appUser?.branch
  const viewableLists = useMemo(() => lists.filter((list) => isHQAuth || !list.branch_id || list.branch_id === 'common' || list.branch_id === userBranch), [lists, isHQAuth, userBranch])
  const submitSearch = useAiSearchSubmit({ searchQuery, aiMode, isAiActive: localAi.isAiActive, isGenerating: localAi.isGenerating, isContextProcessing: contextBuilder.isProcessing, systemPrompt: dynamicSystemPrompt, appUser, excelData: excelUploader.excelData, excelFileName: excelUploader.fileName, matchedShortcuts, setResponse: localAi.setResponse, setIsGenerating: localAi.setIsGenerating, buildAiContext: contextBuilder.buildAiContext, askLocalAi: localAi.askLocalAi, onShortcutClick: handleShortcutClick })

  useEffect(() => { if (!localAi.isAiActive && aiMode !== 'off') setAiMode('off'); if (localAi.isAiActive && aiMode === 'off') setAiMode('basic') }, [localAi.isAiActive, aiMode])
  const companyCode = appUser?.company_code
  useEffect(() => {
    if (!companyCode) return
    v2AuthFetch('/api/v2/r/branches', { headers: { 'x-company-id': companyCode } })
      .then((res) => (res.ok ? res.json() : { rows: [] }))
      .then((data) => {
        const rows = (data?.rows || []) as Array<{ name?: string; branch_name?: string; status?: string }>
        setBranches(rows.filter((b) => b.status !== 'DELETED').map((b) => (b.name ?? b.branch_name) as string).filter(Boolean))
      })
      .catch((error) => console.error('AI 지점 목록 로드 실패:', error))
  }, [companyCode])
  useEffect(() => { if (localAi.response && !localAi.isGenerating) { if (localAi.response.includes('자재 목록')) excelUploader.setDetectedType('items'); else if (localAi.response.includes('일반전표')) excelUploader.setDetectedType('entries'); else if (localAi.response.includes('거래처 목록')) excelUploader.setDetectedType('clients') } }, [localAi.response, localAi.isGenerating])

  const handleFileChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!isExcelFile(file)) { toast.error('엑셀 파일(.xlsx, .xls, .csv)만 선택할 수 있습니다.'); event.target.value = ''; return }
    try { const rows = await excelUploader.parseExcelFile(file); toast.success(`"${file.name}" 파싱 성공! (총 ${rows.length}행)`); setSearchQuery(`${file.name} 분석하고 등록해줘.`) } catch (error) { console.error(error); toast.error('엑셀 파일 파싱에 실패했습니다.') } finally { event.target.value = '' }
  }
  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) submitSearch() }
  const clearSearch = () => { setSearchQuery(''); localAi.setResponse(''); excelUploader.handleReset() }

  return <div className="w-full overflow-x-clip transition-all duration-[600ms] flex flex-col space-y-6 px-1"><div className="w-full max-w-4xl flex flex-col items-center justify-center space-y-3 z-10 mx-auto"><AiSearchHero weather={weather} isSearching={isSearching} mascotDrag={mascotDrag} dragContainerRef={dragContainerRef} mascotBubble={mascotBubble} mascotMood={mascotMood} isDraggingMascot={isDraggingMascot} isAiActive={localAi.isAiActive} t={t} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} /><div onDragOver={fileDrop.handleDragOver} onDragLeave={fileDrop.handleDragLeave} onDrop={fileDrop.handleDrop} className="order-4 w-full space-y-4"><AiSearchInput fileInputRef={fileInputRef} searchQuery={searchQuery} isDraggingFile={fileDrop.isDraggingFile} isListening={isListening} isAiActive={localAi.isAiActive} isGenerating={localAi.isGenerating} isDownloading={localAi.isDownloading} isSupported={localAi.isSupported} progress={localAi.progress} statusText={localAi.statusText} aiMode={aiMode} t={t} onSearchQueryChange={setSearchQuery} onFileChange={handleFileChange} onVoiceInput={startVoiceInput} onClear={clearSearch} onKeyDown={handleKeyDown} onSubmit={submitSearch} onToggleAi={localAi.toggleAi} onAiModeChange={setAiMode} /><LocalAiResultView isGenerating={localAi.isGenerating} response={localAi.response} detectedType={excelUploader.detectedType} isUploading={excelUploader.isUploading} onUpload={excelUploader.uploadToFirebase} onResetExcel={excelUploader.handleReset} searchQuery={searchQuery} onDownloadRequest={() => downloads.handleDownloadWarehouse(lists[0]?.id || 'wh-1', lists[0]?.list_name || '1번 창고')} />{downloadTriggers && <AiDownloadQuickAction downloadTriggers={downloadTriggers} viewableLists={viewableLists} isExporting={downloads.isExporting} hasPermission={hasPermission} onDownloadWarehouse={downloads.handleDownloadWarehouse} onDownloadAllWarehouses={downloads.handleDownloadAllWarehouses} onDownloadExpenses={downloads.handleDownloadExpenses} onDownloadJournalEntries={downloads.handleDownloadJournalEntries} onDownloadPayrolls={downloads.handleDownloadPayrolls} onDownloadAttendance={downloads.handleDownloadAttendance} onDownloadLeaves={downloads.handleDownloadLeaves} onDownloadSalesOrders={downloads.handleDownloadSalesOrders} onDownloadProductionOrders={downloads.handleDownloadProductionOrders} onDownloadBOM={downloads.handleDownloadBOM} onDownloadClients={downloads.handleDownloadClients} />}<AiSearchShortcuts appUser={appUser} searchQuery={searchQuery} shortcuts={matchedShortcuts} t={t} onShortcutClick={handleShortcutClick} /></div></div></div>
}
