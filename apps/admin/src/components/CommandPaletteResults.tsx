"use client";

import { Sparkles } from "lucide-react";
import { SearchItem } from "./commandPaletteData";

interface CommandPaletteResultsProps {
  isAiActive: boolean;
  response: string;
  isGenerating: boolean;
  results: SearchItem[];
  query: string;
  onNavigate: (url: string) => void;
}

export function CommandPaletteResults({
  isAiActive,
  response,
  isGenerating,
  results,
  query,
  onNavigate,
}: CommandPaletteResultsProps) {
  return (
    <div className="flex-1 overflow-y-auto max-h-[350px] p-2 space-y-2">
      {isAiActive && (response || isGenerating) && (
        <div className="p-3 mx-2 mt-1 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-100/50 dark:border-blue-900/30">
          <div className="flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 font-bold mb-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            <span>로컬 AI 답변</span>
          </div>
          {isGenerating ? (
            <div className="flex items-center gap-2 text-sm text-neutral-500 dark:text-neutral-400">
              <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
              <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
              <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce"></div>
              <span>로컬 추론 중...</span>
            </div>
          ) : (
            <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">
              {response}
            </p>
          )}
        </div>
      )}

      {results.length > 0 ? (
        <div className="space-y-1">
          <div className="px-3 text-[11px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
            검색된 바로가기
          </div>
          {results.map((item, idx) => (
            <button
              key={idx}
              onClick={() => onNavigate(item.url)}
              className="w-full text-left flex items-center justify-between p-3 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800/80 transition-colors group"
            >
              <div>
                <div className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                  {item.title}
                </div>
                <div className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">
                  {item.description}
                </div>
              </div>
              <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400">
                {item.category}
              </span>
            </button>
          ))}
        </div>
      ) : (
        query && !isAiActive && (
          <div className="text-center py-6 text-sm text-neutral-400">
            일치하는 검색 결과가 없습니다.
          </div>
        )
      )}

      {!query && (
        <div className="p-3 text-xs text-neutral-400 dark:text-neutral-500 leading-relaxed">
          <div className="font-bold text-neutral-500 dark:text-neutral-400 mb-1.5">검색 팁</div>
          <ul className="space-y-1 list-disc list-inside">
            <li>메뉴명(예: <span className="font-semibold text-neutral-500">매출, 사용자, 고객사</span>)을 입력해 즉시 이동해 보세요.</li>
            <li>로컬 AI 모드를 켜면 검색창에 자연어로 시스템 사용법을 질문할 수 있습니다.</li>
            <li>언제든지 <kbd className="px-1 py-0.5 border rounded bg-neutral-100 dark:bg-neutral-800 text-[10px]">Esc</kbd> 키를 누르면 검색창이 닫힙니다.</li>
          </ul>
        </div>
      )}
    </div>
  );
}
