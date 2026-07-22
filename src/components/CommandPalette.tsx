"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { useRouter } from "next/navigation";
import Fuse from "fuse.js";
import { Search, Sparkles, X, CornerDownLeft, AlertCircle, Lock } from "lucide-react";
import { useLocalAi } from "@/hooks/useLocalAi";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";

interface SearchItem {
  name: string;
  path: string;
  desc: string;
  moduleId: string;
  keywords: string[];
}

export default function CommandPalette() {
    const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchItem[]>([]);
  const router = useRouter();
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

  // 1. 30여 개 기능 메뉴 및 바로가기 정의
  const allShortcuts = useMemo<SearchItem[]>(() => {
    return [
      { name: "대시보드 홈 / AI 검색", path: "/dashboard?tab=ai", desc: "메인 대시보드 홈 및 AI 검색", moduleId: "core", keywords: ["홈", "메인", "home", "main"] },
      { name: "일정 / 캘린더", path: "/dashboard?tab=calendar", desc: "회사 일정 및 캘린더", moduleId: "core", keywords: ["달력", "스케줄", "스케쥴", "일정", "약속", "calendar", "schedule"] },
      { name: "재고 대시보드", path: "/dashboard?tab=inventory", desc: "자재 총괄 현황 및 요약 대시보드", moduleId: "core", keywords: ["재고", "수량", "자재현황", "현황판", "대시보드", "요약"] },
      { name: "스마트 회계 & 자금", path: "/finance", desc: "전표 분개 및 총계정원장", moduleId: "finance", keywords: ["돈", "장부", "회계", "자금", "지출", "매출", "재무", "금융", "전표", "원장"] },
      { name: "일반전표 관리", path: "/finance/journal-entries", desc: "회계 전표 입력 및 전표 내역 조회", moduleId: "finance", keywords: ["전표", "분개", "장부", "회계", "전표입력"] },
      { name: "총계정원장", path: "/finance/general-ledger", desc: "계정과목별 장부 확인 및 조회", moduleId: "finance", keywords: ["원장", "장부", "계정", "회계"] },
      { name: "금융/세무 통합관리", path: "/finance/tax-finance", desc: "세금계산서, 신용카드, 계좌 내역 연동", moduleId: "finance", keywords: ["세금", "카드", "계좌", "은행", "통장", "통합", "세무"] },
      { name: "영업 & 구매 사이클", path: "/sales", desc: "주문 및 수금/미수금 관리", moduleId: "sales", keywords: ["영업", "구매", "발주", "수주", "주문", "납품", "판매"] },
      { name: "수금 관리", path: "/sales?tab=collections", desc: "거래처별 매출 수금 등록 및 미수금 현황", moduleId: "sales", keywords: ["수금", "미수금", "수금액", "수금등록", "돈", "매출수금"] },
      { name: "수주/발주 등록", path: "/sales?tab=sales", desc: "신규 수주 및 발주 건 등록/신청", moduleId: "sales", keywords: ["수주", "발주", "등록", "주문등록", "발주등록"] },
      { name: "주문서 현황", path: "/sales?tab=orders", desc: "영업 주문서 조회 및 진행 상태 확인", moduleId: "sales", keywords: ["주문서", "현황", "주문현황", "오더", "조회"] },
      { name: "발주 결재함", path: "/sales?tab=order-approvals", desc: "직원이 신청한 구매 발주서 승인/반려", moduleId: "sales", keywords: ["결재", "승인", "반려", "발주결재", "결재함"] },
      { name: "확정 발주 관리", path: "/sales?tab=approved-orders", desc: "결재가 승인 완료된 확정 발주 목록 관리", moduleId: "sales", keywords: ["확정", "발주", "관리", "확정발주"] },
      { name: "생산 & 다단계 BOM", path: "/production", desc: "자재 명세서 및 공정 제어", moduleId: "production", keywords: ["생산", "공정", "BOM", "자재명세서", "제조"] },
      { name: "BOM 목록", path: "/production?tab=bom", desc: "다단계 자재 명세서(Bill of Materials) 설정", moduleId: "production", keywords: ["BOM", "봄", "명세서", "자재명세서", "목록"] },
      { name: "생산지시 현황", path: "/production?tab=orders", desc: "공정 지시 등록 및 실시간 진행률 관리", moduleId: "production", keywords: ["지시", "생산지시", "현황", "공정지시"] },
      { name: "인사 & 급여 관리", path: "/hr", desc: "직원 급여 및 인사 정보 관리", moduleId: "hr", keywords: ["인사", "급여", "월급", "직원", "사람", "인적"] },
      { name: "근태 기록", path: "/hr?tab=attendance", desc: "직원별 출퇴근 및 근무 시간 현황", moduleId: "hr", keywords: ["출퇴근", "근태", "출근", "퇴근", "지각", "근무"] },
      { name: "급여 명세", path: "/hr?tab=payroll", desc: "매월 직원 급여 대장 작성 및 명세서 전송", moduleId: "hr", keywords: ["급여", "명세서", "월급", "명세"] },
      { name: "휴가 관리", path: "/hr?tab=leave", desc: "연차/휴가 신청 및 부서별 연차 관리", moduleId: "hr", keywords: ["휴가", "연차", "월차", "반차", "조퇴", "신청"] },
      { name: "직원 관리", path: "/hr?tab=staff", desc: "조직 내 임직원 인사카드 및 권한 설정", moduleId: "hr", keywords: ["직원", "인사", "인사카드", "사원", "멤버"] },
      { name: "다목적 전자결재", path: "/approval", desc: "기안 상신 및 지점별 결재 처리", moduleId: "approval", keywords: ["결재", "결제", "전자결재", "기안", "상신", "사인", "도장"] },
      { name: "내 결재 문서", path: "/approval?tab=mine", desc: "내가 기안한 상신 문서 진행도 조회", moduleId: "approval", keywords: ["내결재", "기안문서", "상신문서", "진행"] },
      { name: "결재 대기함", path: "/approval?tab=pending", desc: "내가 승인해야 할 수신 문서 결재 처리", moduleId: "approval", keywords: ["대기함", "승인대기", "수신", "결재대기"] },
      { name: "창고 재고이동", path: "/warehouse/branch-transfer", desc: "창고 간 원부자재/상품 이동 이동표 작성", moduleId: "core", keywords: ["이동", "재고이동", "이동표", "창고이동", "자재이동"] },
      { name: "입출고 내역", path: "/warehouse/transactions", desc: "회사 내 전체 창고의 수불 내역 리스트 조회", moduleId: "core", keywords: ["입출고", "수불", "내역", "히스토리", "자재내역", "기록"] },
      { name: "거래처 관리", path: "/warehouse/clients", desc: "영업/구매 거래처 마스터 정보", moduleId: "core", keywords: ["거래처", "회사", "파트너", "고객", "처"] },
      { name: "구독 및 결제 관리", path: "/settings/billing", desc: "서비스 플랜 변경 및 결제 정보", moduleId: "core", keywords: ["구독", "결제", "요금", "플랜", "돈", "billing"] },
      { name: "게시판 / 공지사항", path: "/board/notice", desc: "회사 소통 게시판 및 공지사항", moduleId: "core", keywords: ["게시판", "공지", "공지사항", "글", "소통"] },
      { name: "시스템 도움말", path: "/manual", desc: "코빌 사용 설명서 및 PWA 가이드", moduleId: "core", keywords: ["도움말", "매뉴얼", "설명서", "가이드", "사용법", "manual"] },
      { name: "고객센터", path: "/support", desc: "1:1 문의 게시판 및 고객 문의 접수", moduleId: "core", keywords: ["문의", "접수", "고객", "센터", "질문", "support"] },
      { name: "시스템 공지", path: "/system-notices", desc: "전체 시스템 공지사항 조회", moduleId: "core", keywords: ["공지", "시스템공지", "공지사항", "공고"] },
      { name: "환경 설정", path: "/settings", desc: "회사 정보 및 사용자 권한 설정", moduleId: "core", keywords: ["설정", "환경", "옵션", "권한", "회사정보", "settings"] }
    ];
  }, []);

  // 2. 단축키 감지 및 글로벌 이벤트 리스너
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
    const handleOpenEvent = () => {
      setIsOpen(true);
    };
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("open-command-palette", handleOpenEvent);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("open-command-palette", handleOpenEvent);
    };
  }, []);

  // 3. 바깥 영역 클릭 시 모달 닫기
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

  // 4. Fuzzy Search 실행
  useEffect(() => {
    if (!query) {
      setResults([]);
      return;
    }

    const fuse = new Fuse(allShortcuts, {
      keys: ["name", "desc", "keywords"],
      threshold: 0.4,
    });

    const searchResults = fuse.search(query).map((r) => r.item);
    setResults(searchResults);
  }, [query, allShortcuts]);

  // 5. 로컬 AI 질문 제출
  const handleAiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || !isAiActive || isGenerating) return;

    askLocalAi(
      query,
      "너는 자재관리 ERP 서비스인 '코빌원(Cobuild One)'의 사용자 도우미 로컬 AI야. 사용자가 묻는 메뉴의 사용 방법이나 ERP 기능 정보에 대해서는 친절하게 한국어로 대답하고, 그 외의 일상적인 질문이나 일반 지식에 대해서도 유연하고 자연스러운 챗봇처럼 자유롭게 답변해줘. 단, 사용자가 '오늘 매출 얼마야?', '재고 얼마나 남았어?' 등 실시간 데이터를 물어보면 '아직 제가 실시간 매출이나 재고 데이터를 직접 조회할 권한이 없습니다. 관련 메뉴를 확인해주세요.'라고 안내해줘. 절대 엉뚱하게 날씨 이야기를 하지 마. 만약 이전 대화 기억과 관련해 물어보면, '이제 최근 10번의 대화를 기억하도록 업데이트 되었습니다!'라고 알려줘."
    );
  };

  const handleShortcutClick = (shortcut: SearchItem) => {
    if (shortcut.moduleId === "core") {
      router.push(shortcut.path);
      setIsOpen(false);
    } else {
      const activeModules = appUser?.activeModules || {};
      const isActive = activeModules[shortcut.moduleId]?.status === "ACTIVE";
      if (isActive) {
        router.push(shortcut.path);
        setIsOpen(false);
      } else {
        alert(`"${shortcut.name}" 모듈은 현재 구독되어 있지 않습니다. 설정 > 구독 관리 메뉴에서 활성화해주세요.`);
      }
    }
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
            placeholder={isAiActive ? "로컬 AI에게 ERP 메뉴나 질문을 던져보세요... (Enter)" : "ERP 기능/메뉴 검색... (검색어 입력)"}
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
              <span>{t('로컬 AI 도우미 (보안 모드)')}</span>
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
                <span>{t('WebGPU 미지원 기기')}</span>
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

        {/* 결과 스크롤 영역 */}
        <div className="flex-1 overflow-y-auto max-h-[350px] p-2 space-y-2">
          {/* AI Response */}
          {isAiActive && (response || isGenerating) && (
            <div className="p-3 mx-2 mt-1 rounded-xl bg-blue-50/50 dark:bg-blue-950/20 border border-blue-100/50 dark:border-blue-900/30">
              <div className="flex items-center gap-1.5 text-xs text-blue-600 dark:text-blue-400 font-bold mb-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{t('로컬 AI 답변')}</span>
              </div>
              {isGenerating ? (
                <div className="flex items-center gap-2 text-sm text-neutral-500 dark:text-neutral-400">
                  <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                  <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                  <div className="w-1.5 h-1.5 bg-blue-500 rounded-full animate-bounce"></div>
                  <span>{t('로컬 추론 중...')}</span>
                </div>
              ) : (
                <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed whitespace-pre-wrap">
                  {response}
                </p>
              )}
            </div>
          )}

          {/* Fuzzy Search Results */}
          {results.length > 0 ? (
            <div className="space-y-1">
              <div className="px-3 text-[11px] font-bold text-neutral-400 uppercase tracking-wider mb-1">
                {t('검색 결과')}</div>
              {results.map((item, idx) => {
                const isLocked = item.moduleId !== "core" && !(appUser?.activeModules?.[item.moduleId]?.status === "ACTIVE");
                return (
                  <button
                    key={idx}
                    onClick={() => handleShortcutClick(item)}
                    className="w-full text-left flex items-center justify-between p-3 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800/80 transition-colors group"
                  >
                    <div>
                      <div className="text-sm font-semibold text-neutral-800 dark:text-neutral-200 group-hover:text-blue-600 dark:group-hover:text-blue-400">
                        {item.name}
                      </div>
                      <div className="text-xs text-neutral-400 dark:text-neutral-500 mt-0.5">
                        {item.desc}
                      </div>
                    </div>
                    {isLocked ? (
                      <Lock className="w-3.5 h-3.5 text-orange-500 shrink-0 bg-orange-100 dark:bg-orange-950/50 p-0.5 rounded" />
                    ) : (
                      <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400">
                        {t('바로가기')}</span>
                    )}
                  </button>
                );
              })}
            </div>
          ) : (
            query && !isAiActive && (
              <div className="text-center py-6 text-sm text-neutral-400">
                {t('일치하는 메뉴가 없습니다.')}</div>
            )
          )}

          {/* Tips */}
          {!query && (
            <div className="p-3 text-xs text-neutral-400 dark:text-neutral-500 leading-relaxed">
              <div className="font-bold text-neutral-500 dark:text-neutral-400 mb-1.5">{t('검색 팁')}</div>
              <ul className="space-y-1 list-disc list-inside">
                <li><span className="font-semibold">{t('회계, BOM, 급여, 연차')}</span> {t('등을 입력하여 빠르게 메뉴로 이동해 보세요.')}</li>
                <li>{t('로컬 AI 모드가 켜진 경우, ERP 질문을 자유롭게 입력해 답변을 구해보세요.')}</li>
                <li><kbd className="px-1 py-0.5 border rounded bg-neutral-100 dark:bg-neutral-800 text-[10px]">Esc</kbd>{t('를 누르면 창이 닫힙니다.')}</li>
              </ul>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
