import { useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Fuse from "fuse.js";
import { Search, Sparkles, X, CornerDownLeft, AlertCircle } from "lucide-react";
import { useLocalAi } from "@/hooks/useLocalAi";

interface SearchItem {
  title: string;
  description: string;
  url: string;
  category: string;
}

const SEARCH_ITEMS: SearchItem[] = [
  { title: "대시보드", description: "매출 요약, 가입자 통계 및 긴급 점검 설정", url: "/", category: "이동" },
  { title: "매출 통계 차트", description: "주/월/년 통계 매출액 시각화 및 차트 분석", url: "/sales", category: "이동" },
  { title: "고객사 관리", description: "고객 회사 목록, 인원 한도 제어 및 플랜 상태 수정", url: "/companies", category: "이동" },
  { title: "사용자 관리", description: "전체 사용자 조회, 직급 및 권한 설정 관리", url: "/users", category: "이동" },
  { title: "시스템 공지", description: "전체 공지사항 작성 및 관리", url: "/system-notices", category: "이동" },
  { title: "시스템/API 관리", description: "API 토큰 및 시스템 구성 관리", url: "/system-api", category: "이동" },
  { title: "설정", description: "개인 프로필 설정 및 비밀번호 변경", url: "/settings", category: "이동" }
];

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

  // 1. 단축키 (Cmd+K / Ctrl+K) 감지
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

  // 2. 바깥 영역 클릭 시 모달 닫기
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
  }, [isOpen]);

  // 3. Fuzzy Search 실행
  useEffect(() => {
    if (!query) {
      setResults([]);
      return;
    }

    const fuse = new Fuse(SEARCH_ITEMS, {
      keys: ["title", "description"],
      threshold: 0.4,
    });

    const searchResults = fuse.search(query).map((r) => r.item);
    setResults(searchResults);
  }, [query]);

  // 4. 로컬 AI 질문 제출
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
        {/* 상단 검색바 */}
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

        {/* 로컬 AI 활성화 스위치 영역 */}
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
                <span className={`absolute top-1 left-1 bg-white w-4 h-4 rounded-full transition-transform duration-300 ${
                  isAiActive ? 'translate-x-5' : 'translate-x-0'
                }`} />
              </button>
            ) : (
              <div className="flex items-center gap-1 text-[11px] text-amber-600 dark:text-amber-500 font-medium">
                <AlertCircle className="w-3.5 h-3.5" />
                <span>WebGPU 미지원 기기</span>
              </div>
            )}
          </div>

          {/* 다운로드 중일 때 펄스 애니메이션 프로그레스 바 */}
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

        {/* 결과 스크롤 영역 */}
        <div className="flex-1 overflow-y-auto max-h-[350px] p-2 space-y-2">
          {/* 1. 로컬 AI 응답 창 */}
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

          {/* 2. Fuzzy Search 바로가기 결과 */}
          {results.length > 0 ? (
            <div className="space-y-1">
              <div className="px-3 text-[11px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
                검색된 바로가기
              </div>
              {results.map((item, idx) => (
                <button
                  key={idx}
                  onClick={() => handleNavigate(item.url)}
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

          {/* 3. 검색어 입력이 없을 때 기본 추천 가이드 */}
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
      </div>
    </div>
  );
}
