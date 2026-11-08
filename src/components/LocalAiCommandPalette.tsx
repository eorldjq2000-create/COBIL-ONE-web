"use client";

import { useState, useEffect, useRef } from "react";
import Fuse from "fuse.js";
import { Search, X, CornerDownLeft } from "lucide-react";
import { useLocalAi } from "@/hooks/useLocalAi";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { hasPermission } from "@/utils/permissions";
import { hasModuleForUser } from "@/hooks/sidebar/hasModuleForUser";
import { useLocalizedRouter } from "@/hooks/useLocalizedRouter";
import { SearchItem, searchableShortcuts } from "@/data/searchableShortcuts";
import CommandPaletteAiSection from "./command-palette/CommandPaletteAiSection";
import CommandPaletteResultList from "./command-palette/CommandPaletteResultList";
import ModalPortal from "@/components/common/ModalPortal";

export default function LocalAiCommandPalette() {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchItem[]>([]);
  const [isComposing, setIsComposing] = useState(false);
  const router = useLocalizedRouter();
  const modalRef = useRef<HTMLDivElement>(null);
  const { appUser } = useAuth();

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

  const allShortcuts = searchableShortcuts;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "k") {
        event.preventDefault();
        setIsOpen((prev) => !prev);
      }
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    const handleOpenEvent = () => setIsOpen(true);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("open-command-palette", handleOpenEvent);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("open-command-palette", handleOpenEvent);
    };
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (modalRef.current && !modalRef.current.contains(event.target as Node)) {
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
    const fuse = new Fuse(allShortcuts, {
      keys: ["name", "desc", "keywords"],
      threshold: 0.4,
    });
    setResults(fuse.search(query).map((res) => res.item));
  }, [query, allShortcuts]);

  const handleShortcutClick = (shortcut: SearchItem) => {
    const isAllowed = !shortcut.permissionKey || hasPermission(appUser as any, shortcut.permissionKey as any);
    if (!isAllowed) {
      toast.error("해당 모듈 접근 권한이 없습니다.");
      return;
    }
    if (shortcut.moduleId === "core" || hasModuleForUser(appUser, shortcut.moduleId)) {
      router.push(shortcut.path);
      setIsOpen(false);
    } else {
      toast.error(`"${shortcut.name}" 모듈은 현재 구독되어 있지 않습니다. 설정 > 구독 관리 메뉴에서 활성화해주세요.`);
    }
  };

  const handleAiSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    if (isComposing || !query.trim() || isGenerating) return;
    if (!isAiActive) {
      if (results.length > 0) handleShortcutClick(results[0]);
      return;
    }
    askLocalAi(
      query,
      "너는 자재관리 ERP 서비스인 '코빌원(Cobuild One)'의 사용자 도우미 로컬 AI야. 사용자가 묻는 메뉴의 사용 방법이나 ERP 기능 정보에 대해서는 친절하게 한국어로 대답하고, 그 외의 일상적인 질문이나 일반 지식에 대해서도 유연하고 자연스러운 챗봇처럼 자유롭게 답변해줘. 단, 사용자가 '오늘 매출 얼마야?', '재고 얼마나 남았어?' 등 실시간 데이터를 물어보면 '아직 제가 실시간 매출이나 재고 데이터를 직접 조회할 권한이 없습니다. 관련 메뉴를 확인해주세요.'라고 안내해줘. 절대 엉뚱하게 날씨 이야기를 하지 마. 만약 이전 대화 기억과 관련해 물어보면, '이제 최근 10번의 대화를 기억하도록 업데이트 되었습니다!'라고 알려줘."
    );
  };

  if (!isOpen) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-start justify-center pt-[15vh] px-4 bg-black/40 dark:bg-black/60 backdrop-blur-sm">
        <div
          ref={modalRef}
          className="bg-white/95 dark:bg-neutral-900/95 border border-neutral-200/60 dark:border-neutral-800/60 shadow-2xl rounded-2xl max-w-xl w-full overflow-hidden flex flex-col transition-opacity transition-transform animate-in fade-in zoom-in-95 duration-200"
        >
          <form onSubmit={handleAiSubmit} className="flex items-center gap-3 px-4 py-3.5 border-b border-neutral-200/50 dark:border-neutral-800/50">
            <label htmlFor="command-palette-search-input" className="sr-only">ERP 기능 및 메뉴 검색</label>
            <Search className="w-5 h-5 text-neutral-400 shrink-0" />
            <input
              id="command-palette-search-input"
              name="query"
              type="text"
              autoComplete="off"
              aria-label={isAiActive ? "로컬 AI 질문 및 메뉴 검색" : "ERP 기능 및 메뉴 검색"}
              placeholder={isAiActive ? "로컬 AI에게 ERP 메뉴나 질문을 던져보세요... (Enter)" : "ERP 기능/메뉴 검색... (검색어 입력)"}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onCompositionStart={() => setIsComposing(true)}
              onCompositionEnd={() => setIsComposing(false)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && (isComposing || event.nativeEvent.isComposing)) {
                  event.preventDefault();
                }
              }}
              className="w-full bg-transparent border-none outline-none text-neutral-800 dark:text-neutral-100 placeholder-neutral-400 text-base"
              autoFocus
            />
            <div className="flex items-center gap-1.5 shrink-0">
              {isAiActive && (
                <button
                  type="submit"
                  aria-label="로컬 AI 질문 전송"
                  disabled={!query.trim() || isGenerating}
                  className="p-1.5 bg-blue-50 dark:bg-blue-900/20 text-blue-600 dark:text-blue-400 rounded-lg hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors disabled:opacity-50"
                >
                  <CornerDownLeft className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                aria-label="닫기"
                onClick={() => setIsOpen(false)}
                className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg text-neutral-400 hover:text-neutral-600 transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </form>

          <CommandPaletteAiSection
            isSupported={isSupported}
            isAiActive={isAiActive}
            isDownloading={isDownloading}
            progress={progress}
            statusText={statusText}
            response={response}
            isGenerating={isGenerating}
            toggleAi={toggleAi}
          />

          <div className="flex-1 overflow-y-auto max-h-[350px] p-2 space-y-2">
            <CommandPaletteResultList
              results={results}
              query={query}
              isAiActive={isAiActive}
              appUser={appUser}
              onSelectShortcut={handleShortcutClick}
            />
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
