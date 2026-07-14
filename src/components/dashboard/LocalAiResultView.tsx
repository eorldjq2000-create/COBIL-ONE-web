"use client"

// 단일 책임: 로컬 AI 답변 출력 영역 UI만 담당
import { Sparkles } from "lucide-react"

interface LocalAiResultViewProps {
  isGenerating: boolean
  response: string
}

export default function LocalAiResultView({ isGenerating, response }: LocalAiResultViewProps) {
  if (!isGenerating && !response) return null

  return (
    <div className="p-4 rounded-2xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-200/40 dark:border-blue-900/30 animate-in fade-in slide-in-from-top-2 duration-300">
      <div className="flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 font-bold mb-2.5">
        <Sparkles className="w-3.5 h-3.5 animate-pulse" />
        <span>코빌원 AI 기능 안내</span>
      </div>

      {isGenerating ? (
        <div className="flex items-center gap-2 text-sm text-neutral-500 dark:text-neutral-400">
          <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce [animation-delay:-0.3s]" />
          <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce [animation-delay:-0.15s]" />
          <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce" />
          <span>AI가 답변을 생성 중입니다...</span>
        </div>
      ) : (
        <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">
          {response}
        </p>
      )}
    </div>
  )
}
