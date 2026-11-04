"use client";

import { Sparkles, AlertCircle } from "lucide-react";

interface CommandPaletteAiToggleProps {
  isSupported: boolean;
  isAiActive: boolean;
  isDownloading: boolean;
  progress: number;
  statusText: string;
  toggleAi: () => void;
}

export function CommandPaletteAiToggle({
  isSupported,
  isAiActive,
  isDownloading,
  progress,
  statusText,
  toggleAi,
}: CommandPaletteAiToggleProps) {
  return (
    <div className="px-4 py-3 bg-neutral-50 dark:bg-neutral-950/40 border-b border-neutral-200/40 dark:border-neutral-800/40 flex flex-col gap-2 shrink-0">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 dark:text-neutral-400">
          <Sparkles className="w-4 h-4 text-blue-500 animate-pulse" />
          <span>로컬 AI 보조 모드 (보안 강화)</span>
        </div>

        {isSupported ? (
          <button
            onClick={toggleAi}
            disabled={isDownloading}
            className={`w-11 h-6 rounded-full transition-colors duration-300 relative ${
              isAiActive ? 'bg-blue-600' : 'bg-neutral-300 dark:bg-neutral-800'
            }`}
          >
            <span
              className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform duration-300 ${
                isAiActive ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        ) : (
          <div className="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-500 font-medium">
            <AlertCircle className="w-3.5 h-3.5" />
            <span>WebGPU 미지원 기기</span>
          </div>
        )}
      </div>

      {isDownloading && (
        <div className="mt-1 space-y-1">
          <div className="flex justify-between text-[11px] text-neutral-500 font-medium">
            <span>{statusText || "AI 모델 패키지 다운로드 중..."}</span>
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
  );
}
