"use client"

// 단일 책임: 로컬 AI ON/OFF 토글 버튼 + 다운로드 진행 바 UI만 담당
import { Sparkles, AlertCircle } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext";

interface LocalAiToggleProps {
  isAiActive: boolean
  isDownloading: boolean
  isSupported: boolean
  progress: number
  statusText: string
  toggleAi: () => void
}

export default function LocalAiToggle({
  isAiActive,
  isDownloading,
  isSupported,
  progress,
  statusText,
  toggleAi,
}: LocalAiToggleProps) {
    const { t } = useLanguage();
  return (
    <div className="flex flex-col items-center gap-1">
      {/* 돋보기 위 AI ON/OFF 토글 */}
      <div className="flex items-center justify-center">
        {isSupported ? (
          <button
            type="button"
            onClick={toggleAi}
            disabled={isDownloading}
            title={isAiActive ? "로컬 AI 끄기" : "로컬 AI 켜기 (ERP 기능 도우미)"}
            className={`flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold transition-all duration-300 border whitespace-nowrap ${
              isAiActive
                ? "bg-blue-600 text-white border-blue-500 shadow-sm shadow-blue-500/30"
                : "bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700"
            } ${isDownloading ? "opacity-60 cursor-wait" : "hover:opacity-80"}`}
          >
            <Sparkles className="w-2.5 h-2.5" />
            <span>{isAiActive ? "AI ON" : "AI"}</span>
          </button>
        ) : (
          <span className="flex items-center gap-1 text-[9px] text-amber-500 font-bold">
            <AlertCircle className="w-2.5 h-2.5" />
            {t('미지원')}</span>
        )}
      </div>

      {/* 모델 다운로드 진행률 바 (돋보기 위 인라인) */}
      {isDownloading && (
        <div className="w-20 space-y-0.5">
          <div className="w-full h-1 bg-blue-100 dark:bg-blue-900/40 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 rounded-full transition-all duration-300 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="text-[9px] text-blue-500 font-bold text-center block">{progress}%</span>
        </div>
      )}
    </div>
  )
}
