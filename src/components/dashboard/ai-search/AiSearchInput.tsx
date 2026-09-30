import type { ChangeEvent, KeyboardEvent, RefObject } from 'react'
import { CornerDownLeft, Mic, Paperclip, Search, X } from 'lucide-react'
import LocalAiToggle from '@/components/dashboard/LocalAiToggle'

type AiMode = 'off' | 'basic' | 'advanced'

interface AiSearchInputProps {
  fileInputRef: RefObject<HTMLInputElement | null>
  searchQuery: string
  isDraggingFile: boolean
  isListening: boolean
  isAiActive: boolean
  isGenerating: boolean
  isDownloading: boolean
  isSupported: boolean
  progress: number
  statusText: string
  aiMode: AiMode
  t: (key: string) => string
  onSearchQueryChange: (query: string) => void
  onFileChange: (event: ChangeEvent<HTMLInputElement>) => void
  onVoiceInput: () => void
  onClear: () => void
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void
  onSubmit: () => void
  onToggleAi: () => void
  onAiModeChange: (mode: AiMode) => void
}

export function AiSearchInput({ fileInputRef, searchQuery, isDraggingFile, isListening, isAiActive, isGenerating, isDownloading, isSupported, progress, statusText, aiMode, t, onSearchQueryChange, onFileChange, onVoiceInput, onClear, onKeyDown, onSubmit, onToggleAi, onAiModeChange }: AiSearchInputProps) {
  const placeholder = isDraggingFile ? t('📂 엑셀 또는 이미지 파일을 여기에 놓으세요!') : isAiActive ? t('기능 질문, 1번 창고 엑셀 다운로드, 엑셀/이미지 드롭 분석...') : t('지점명, 자재명, 메뉴이름(회계/BOM/급여 등)을 입력하세요...')
  return <div className={`relative bg-white dark:bg-neutral-900 border rounded-2xl shadow-lg p-2.5 flex items-center gap-2 focus-within:ring-2 focus-within:ring-blue-500/50 transition-all ${isDraggingFile ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30 ring-4 ring-blue-500/20' : 'border-neutral-200 dark:border-neutral-800'}`}><input type="file" ref={fileInputRef} className="hidden" accept=".xlsx, .xls, .csv, image/*" onChange={onFileChange} /><button type="button" onClick={() => fileInputRef.current?.click()} className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors shrink-0 text-neutral-500 hover:text-neutral-700" title={t('엑셀/이미지 파일 첨부')}><Paperclip className="w-5 h-5" /></button><button type="button" onClick={onVoiceInput} className={`p-2 rounded-xl transition-colors shrink-0 ${isListening ? 'bg-red-500 text-white animate-pulse' : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 hover:text-neutral-700'}`} title={t('음성 마이크 질문하기')}><Mic className="w-5 h-5" /></button><input type="text" placeholder={placeholder} value={searchQuery} onChange={(event) => onSearchQueryChange(event.target.value)} onKeyDown={onKeyDown} className="flex-1 min-w-0 bg-transparent p-2 text-sm text-neutral-800 dark:text-neutral-100 focus:outline-none font-medium" />{searchQuery.trim() && <button type="button" onClick={onClear} className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors shrink-0 text-neutral-400 hover:text-neutral-600" title={t('지우기')}><X className="w-4 h-4" /></button>}<div className="relative flex flex-col items-center shrink-0 gap-1"><LocalAiToggle isAiActive={isAiActive} isDownloading={isDownloading} isSupported={isSupported} progress={progress} statusText={statusText} toggleAi={onToggleAi} aiMode={aiMode} setAiMode={onAiModeChange} /><button type="button" onClick={onSubmit} disabled={isAiActive && isGenerating} className="p-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors shadow-md shadow-blue-500/20 disabled:opacity-60" title={isAiActive ? t('AI에게 질문하기') : t('검색')}>{isAiActive ? <CornerDownLeft className="w-4 h-4" /> : <Search className="w-4 h-4" />}</button></div></div>
}
