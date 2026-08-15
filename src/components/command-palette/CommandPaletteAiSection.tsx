import { Sparkles, AlertCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface CommandPaletteAiSectionProps {
  isSupported: boolean;
  isAiActive: boolean;
  isDownloading: boolean;
  progress: number;
  statusText: string;
  response: string;
  isGenerating: boolean;
  toggleAi: () => void;
}

export default function CommandPaletteAiSection({
  isSupported,
  isAiActive,
  isDownloading,
  progress,
  statusText,
  response,
  isGenerating,
  toggleAi,
}: CommandPaletteAiSectionProps) {
  const { t } = useLanguage();

  return (
    <>
      {/* 로컬 AI 활성화 스위치 영역 */}
      <div className="px-4 py-3 bg-neutral-50 dark:bg-neutral-950/40 border-b border-neutral-200/40 dark:border-neutral-800/40 flex flex-col gap-2 shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
            <Sparkles className="w-4 h-4 text-blue-500 animate-pulse" />
            <span>{t("로컬 AI 도우미 (보안 모드)")}</span>
          </div>

          {isSupported ? (
            <button
              type="button"
              onClick={toggleAi}
              disabled={isDownloading}
              className={`w-11 h-6 rounded-full transition-colors duration-300 relative ${
                isAiActive ? "bg-blue-600" : "bg-neutral-300 dark:bg-neutral-800"
              }`}
            >
              <span
                className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform duration-300 ${
                  isAiActive ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          ) : (
            <div className="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-500 font-medium">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>{t("WebGPU 미지원 기기")}</span>
            </div>
          )}
        </div>

        {/* 다운로드 중 프로그레스 바 */}
        {isDownloading && (
          <div className="mt-1 space-y-1">
            <div className="flex justify-between text-[11px] text-neutral-500 font-medium">
              <span>{statusText || "로컬 AI 모델 데이터 다운로드 중..."}</span>
              <span className="font-semibold text-blue-600 dark:text-blue-400">{progress}%</span>
            </div>
            <div className="w-full h-1.5 bg-neutral-200 dark:bg-neutral-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-blue-600 rounded-full transition-all duration-300 ease-out"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}
      </div>

      {/* AI Response */}
      {isAiActive && (response || isGenerating) && (
        <div className="p-3 mx-2 mt-1 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-100/50 dark:border-blue-900/30">
          <div className="flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 font-bold mb-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t("로컬 AI 답변")}</span>
          </div>
          {isGenerating ? (
            <div className="flex items-center gap-2 text-sm text-neutral-500 dark:text-neutral-400">
              <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
              <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
              <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce"></div>
              <span>{t("로컬 추론 중...")}</span>
            </div>
          ) : (
            <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">
              {response}
            </p>
          )}
        </div>
      )}
    </>
  );
}
