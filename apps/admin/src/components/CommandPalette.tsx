"use client";

import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Fuse from "fuse.js";
import { Search, X, CornerDownLeft } from "lucide-react";
import { useLocalAi } from "@/hooks/useLocalAi";
import { SEARCH_ITEMS, SearchItem } from "./commandPaletteData";
import { CommandPaletteAiToggle } from "./CommandPaletteAiToggle";
import { CommandPaletteResults } from "./CommandPaletteResults";

export default function CommandPalette() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchItem[]>([]);
  const router = useRouter();
  const modalRef = useRef<HTMLDivElement>(null);

  const {
    isAiActive,
    isDownloading,
    progress,
    statusText,
    isSupported,
    isGenerating,
    response,
    setResponse,
    toggleAi,
    askLocalAi,
  } = useLocalAi();

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setIsOpen((prev) => !prev);
      }
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (modalRef.current && !modalRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.body.style.overflow = "hidden";
      window.addEventListener("mousedown", handleClickOutside);
    } else {
      document.body.style.overflow = "unset";
      setQuery("");
      setResults([]);
      setResponse("");
    }
    return () => {
      window.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, setResponse]);

  useEffect(() => {
    if (!query) {
      setResults([]);
      return;
    }
    const fuse = new Fuse(SEARCH_ITEMS, {
      keys: ["title", "description"],
      threshold: 0.4,
    });
    setResults(fuse.search(query).map((r) => r.item));
  }, [query]);

  const handleAiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || !isAiActive || isGenerating) return;

    askLocalAi(
      query,
      "너는 건설 자재관리 서비스인 '코빌원(Cobuild One)'의 어드민 시스템 보조 로컬 AI야. 사용자가 묻는 시스템 정보나 명령어에 대해 매우 친절하고 간략하게 한국어로 대답해줘."
    );
  };

  const handleNavigate = (url: string) => {
    router.push(url);
    setIsOpen(false);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] px-4 bg-black/40 dark:bg-black/60 backdrop-blur-sm">
      <div 
        ref={modalRef}
        className="bg-white/95 dark:bg-neutral-900/95 border border-neutral-200/60 dark:border-neutral-800/60 shadow-2xl rounded-2xl max-w-xl w-full overflow-hidden flex flex-col transition-all animate-in fade-in zoom-in-95 duration-200"
      >
        <form onSubmit={handleAiSubmit} className="flex items-center gap-3 px-4 py-3.5 border-b border-neutral-200/50 dark:border-neutral-800/50">
          <Search className="w-5 h-5 text-neutral-400 shrink-0" />
          <input 
            type="text"
            placeholder={isAiActive ? "로컬 AI에게 명령하거나 질문해보세요... (Enter 입력)" : "메뉴 검색... (검색하려면 텍스트 입력)"}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full bg-transparent border-none outline-none text-neutral-800 dark:text-neutral-100 placeholder-neutral-400 text-base"
            autoFocus
          />
          <div className="flex items-center gap-1.5 shrink-0">
            {isAiActive && (
              <button 
                type="submit"
                disabled={!query.trim() || isGenerating}
                className="p-1.5 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors disabled:opacity-50"
              >
                <CornerDownLeft className="w-4 h-4" />
              </button>
            )}
            <button 
              type="button"
              onClick={() => setIsOpen(false)}
              className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg text-neutral-400 hover:text-neutral-600 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </form>

        <CommandPaletteAiToggle
          isSupported={isSupported}
          isAiActive={isAiActive}
          isDownloading={isDownloading}
          progress={progress}
          statusText={statusText}
          toggleAi={toggleAi}
        />

        <CommandPaletteResults
          isAiActive={isAiActive}
          response={response}
          isGenerating={isGenerating}
          results={results}
          query={query}
          onNavigate={handleNavigate}
        />
      </div>
    </div>
  );
}
