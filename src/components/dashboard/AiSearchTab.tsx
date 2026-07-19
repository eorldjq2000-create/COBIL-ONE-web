"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import { Cloud, CloudRain, CloudSnow, Sun, Paperclip, X, Search, Lock, ArrowDown, Sparkles, CornerDownLeft } from "lucide-react";
import Mascot3D, { MascotMood } from "@/components/dashboard/Mascot3D";
import LocalAiToggle from "@/components/dashboard/LocalAiToggle";
import LocalAiResultView from "@/components/dashboard/LocalAiResultView";
import AiDownloadQuickAction from "@/components/dashboard/AiDownloadQuickAction";
import { toast } from "sonner";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useExcelUploader } from "@/hooks/useExcelUploader";
import { useAiContextBuilder } from "@/hooks/useAiContextBuilder";
import { useAiSearchDownloads, usePermissionGuard, useDownloadTriggers } from "@/hooks/useAiSearchDownloads";

interface LocalAiState {
  isAiActive: boolean;
  isDownloading: boolean;
  progress: number;
  statusText: string;
  isSupported: boolean;
  isGenerating: boolean;
  response: string;
  setResponse: (val: string) => void;
  toggleAi: () => void;
  askLocalAi: (prompt: string, systemPrompt?: string) => Promise<void>;
}

interface AiSearchTabProps {
  weather: { temp: number; status: string; location: string } | null;
  isSearching: boolean;
  mascotDrag: { x: number; y: number };
  dragContainerRef: React.RefObject<HTMLDivElement | null>;
  handlePointerDown: (e: React.PointerEvent<HTMLDivElement>) => void;
  handlePointerMove: (e: React.PointerEvent<HTMLDivElement>) => void;
  handlePointerUp: (e: React.PointerEvent<HTMLDivElement>) => void;
  mascotBubble: string;
  mascotMood: MascotMood;
  isDraggingMascot: boolean;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  searchQuery: string;
  setSearchQuery: (val: string) => void;
  matchedShortcuts: any[];
  handleShortcutClick: (shortcut: any) => void;
  appUser: any;
  localAi: LocalAiState;
  lists: any[];
}

export default function AiSearchTab({
  weather,
  isSearching,
  mascotDrag,
  dragContainerRef,
  handlePointerDown,
  handlePointerMove,
  handlePointerUp,
  mascotBubble,
  mascotMood,
  isDraggingMascot,
  fileInputRef,
  searchQuery,
  setSearchQuery,
  matchedShortcuts,
  handleShortcutClick,
  appUser,
  localAi,
  lists,
}: AiSearchTabProps) {

  const excelUploader = useExcelUploader();
  const contextBuilder = useAiContextBuilder();

  // 분리된 훅: 권한 판정 + 다운로드 핸들러 + 의도 분석
  const { hasPermission, isHQAuth } = usePermissionGuard(appUser);
  const downloads = useAiSearchDownloads(appUser);
  const downloadTriggers = useDownloadTriggers(searchQuery, lists);

  // 권한 기반 조회 가능 창고 목록 필터링
  const viewableLists = useMemo(() => {
    return lists.filter(l => {
      if (isHQAuth) return true;
      const isCommon  = !l.branch_id || l.branch_id === "common";
      const isMyBranch = l.branch_id === appUser?.branch_id;
      return isCommon || isMyBranch;
    });
  }, [lists, isHQAuth, appUser]);

  const [branches, setBranches] = useState<string[]>([]);
  useEffect(() => {
    const loadBranches = async () => {
      if (!appUser?.company_code) return;
      try {
        const snap = await getDocs(collection(db, "Companies", appUser.company_code, "Branches"));
        setBranches(snap.docs.map(doc => doc.data().branch_name as string).filter(Boolean));
      } catch (e) { console.error("AI 지점 목록 로드 실패:", e); }
    };
    loadBranches();
  }, [appUser?.company_code]);

  // 동적 시스템 프롬프트 조립
  const dynamicSystemPrompt = useMemo(() => {
    const weatherInfo = weather
      ? `현재 본사 날씨 정보: [위치: ${weather.location}], [상태: ${weather.status}], [온도: ${weather.temp}°C] 입니다.`
      : "현재 본사 날씨 정보: 실시간 날씨 데이터가 수집되지 않았습니다.";
    const userInfo = appUser
      ? `로그인 프로필: 이름은 [${appUser.user_name || "사원"}], 직급은 [${appUser.rank || "사원"}], 역할은 [${appUser.role || "사원"}] 입니다. 본사 코드는 [${appUser.company_code || "무소속"}] 입니다.`
      : "로그인 프로필: 로그인 정보가 없습니다.";
    const branchList = branches.length > 0
      ? `등록된 지점 목록: [본사], ${branches.map(b => `[${b}]`).join(", ")}`
      : "등록된 지점 목록: [본사]만 존재합니다.";

    return `당신은 코빌원 ERP 시스템의 똑똑하고 친절한 AI 업무 비서입니다.
아래의 [실시간 날씨 정보], [로그인 사용자 정보], [등록된 지점 목록]과 RAG로 공급되는 [추가 비즈니스 정보]를 활용하여 질문에 지능적으로 답변해주세요.

[기본 시스템 정보]
- ${weatherInfo}
- ${userInfo}
- ${branchList}

[ERP 메뉴 목록 및 이동 경로]
- '대시보드 홈 / AI 검색': /dashboard?tab=ai
- '일정 / 캘린더': /dashboard?tab=calendar
- '재고 대시보드': /dashboard?tab=inventory
- '스마트 회계 & 자금': /finance
- '일반전표 관리': /finance/journal-entries
- '총계정원장': /finance/general-ledger
- '금융/세무 통합관리': /finance/tax-finance
- '영업 & 구매 사이클': /sales
- '생산 & 다단계 BOM': /production
- '인사 & 급여 관리': /hr
- '다목적 전자결재': /approval
- '창고 재고이동': /branch-transfer
- '입출고 내역': /transactions
- '거래처 관리': /clients
- '구독 및 결제 관리': /settings/billing

[답변 작성 가이드]
1. 날씨 질문 시 [실시간 날씨 정보] 기반으로 상세히 안내.
2. 지점·메뉴 질문 시 [지점 목록] 및 [ERP 메뉴 목록]에 입각하여 정확하게 답변.
3. 프로필 질문 시 [로그인 사용자 정보] 기반으로 답변.
4. ERP 기능 사용법은 핵심만 3~5문장 이내 한국어로 친절하게.
5. ERP 범위 외 일반 질문은 RAG 컨텍스트 기반으로 사실에 입각하여 성실하게 한국어로 답변.`;
  }, [weather, appUser, branches]);

  // AI ON: ERP 질문 전송 / AI OFF: 메뉴 바로가기
  // 3. Track search query to trigger mascot walk & repositioning (디바운스 적용)
  useEffect(() => {
    if (searchQuery.trim() !== "") {
      setIsSearching(true)
      
      const t = setTimeout(() => {
        if (matchedShortcuts.length > 0) {
          setMascotMood('wave')
          setMascotBubble("빠른 메뉴를 찾았어요! 🐶💛")
        } else {
          setMascotMood('idle')
          setMascotBubble("일치하는 메뉴가 없네요... 😢\n엔터를 쳐서 AI에게 물어보세요!")
        }
      }, 600) // 타이핑 중에는 조용히 있다가 0.6초 멈추면 결과만 대답
      
      return () => {
        clearTimeout(t)
        // 타이핑 중일 때의 임시 상태
        setMascotMood('walk')
        setMascotBubble("메뉴 검색 중... 🐾")
      }
    } else {
      setIsSearching(false)
    }
  }, [searchQuery, matchedShortcuts, setMascotBubble, setIsSearching, setMascotMood])

  const handleSearchSubmit = async () => {
    if (!searchQuery.trim()) return;
    if (localAi.isAiActive) {
      localAi.setResponse("");
      const ragContext = await contextBuilder.buildAiContext(searchQuery);
      let excelContext = "";
      if (excelUploader.excelData.length > 0) {
        const sample = excelUploader.excelData.slice(0, 3);
        const cols   = Object.keys(excelUploader.excelData[0] || {});
        excelContext = `\n\n--- [첨부 엑셀 파일 정보] ---\n파일명: ${excelUploader.fileName}\n데이터 건수: ${excelUploader.excelData.length}건\n컬럼 구조: [${cols.join(", ")}]\n상위 3개 행 샘플: ${JSON.stringify(sample)}\n\n사용자가 이 파일의 업로드나 분석을 요구했습니다. '자재 목록', '일반전표', '거래처 목록' 중 하나로 대형 분류를 판별하고 설명해줘.`;
      }
      await localAi.askLocalAi(searchQuery, `${dynamicSystemPrompt}\n\n${ragContext}${excelContext}`);
    } else {
      if (matchedShortcuts.length > 0) handleShortcutClick(matchedShortcuts[0]);
    }
  };

  // AI 답변 완료 시 엑셀 데이터 성격 분류 판독
  useEffect(() => {
    if (localAi.response && !localAi.isGenerating) {
      const res = localAi.response;
      if      (res.includes("자재 목록"))  excelUploader.setDetectedType("items");
      else if (res.includes("일반전표"))   excelUploader.setDetectedType("entries");
      else if (res.includes("거래처 목록")) excelUploader.setDetectedType("clients");
    }
  }, [localAi.response, localAi.isGenerating]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      await excelUploader.parseExcelFile(file);
      toast.success(`"${file.name}" 파싱 성공! (총 ${excelUploader.excelData.length}행)`);
      setSearchQuery(`${file.name} 분석하고 등록해줘.`);
    } catch (err) {
      console.error(err);
      toast.error("엑셀 파일 파싱에 실패했습니다.");
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" && !e.nativeEvent.isComposing) handleSearchSubmit();
  };

  return (
    <div className="w-full transition-all duration-[600ms] flex flex-col space-y-6 px-1">
      <div className="w-full max-w-4xl flex flex-col items-center justify-center space-y-3 z-10 mx-auto">

        {/* 날씨 배지 */}
        {weather && (
          <div className="order-1 z-10 flex items-center gap-2 bg-white/60 dark:bg-neutral-900/60 backdrop-blur-md px-4 py-2 rounded-full border border-neutral-200/50 dark:border-neutral-800 text-xs font-bold shadow-sm">
            <span key={`${weather.location}_${weather.temp}`} className="weather-text-fade flex items-center gap-1.5 text-neutral-800 dark:text-neutral-200">
              {weather.status === "비"   && <CloudRain  className="w-4 h-4 text-blue-500 animate-bounce" />}
              {weather.status === "눈"   && <CloudSnow  className="w-4 h-4 text-sky-400 animate-spin"   style={{ animationDuration: "6s" }} />}
              {weather.status === "흐림" && <Cloud      className="w-4 h-4 text-neutral-400 animate-pulse" />}
              {weather.status === "맑음" && <Sun        className="w-4 h-4 text-orange-500 animate-spin" style={{ animationDuration: "10s" }} />}
              <span>{weather.location || "현재위치"} • {weather.status} {weather.temp}°C</span>
            </span>
          </div>
        )}

        {/* 타이틀 */}
        <div className="order-2 text-center space-y-2">
          <h2 className="text-2xl font-black text-neutral-800 dark:text-white flex items-center justify-center gap-2">
            {localAi.isAiActive ? <><Sparkles className="w-6 h-6 text-blue-500 animate-pulse" /> 코빌원 AI 업무 비서</> : "무엇이든 검색해 보세요"}
          </h2>
          <p className="text-xs text-neutral-400 dark:text-neutral-500">
            {localAi.isAiActive
              ? "실시간 날씨/환율 질문, 재고/지출/결재 대기 요약, 엑셀 첨부 자동 등록까지 대행합니다."
              : "창고 지점, 자재 목록, 인사/회계 사이드바 메뉴 등 코빌원의 모든 위치로 이동할 수 있습니다."}
          </p>
        </div>

        {/* 마스코트: 검색창 바로 위 배치, 검색 시 우측 바깥 경계로 자연스럽게 대피 */}
        <div
          ref={dragContainerRef}
          className={`order-3 relative w-full h-[180px] flex items-center justify-center pointer-events-none z-20 transition-transform duration-[800ms] cubic-bezier(0.16,1,0.3,1) will-change-transform ${
            isSearching
              ? "translate-y-[245px] md:translate-x-[470px] translate-x-0"
              : (!localAi.isAiActive
                  ? "translate-y-[82px] md:translate-x-[270px] translate-x-0"
                  : "translate-y-0 translate-x-0")
          }`}
        >
          <div onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp}
            style={{ transform: `translate(${mascotDrag.x}px, ${mascotDrag.y}px)` }}
            className="absolute z-20 cursor-grab active:cursor-grabbing pointer-events-auto">
            <Mascot3D mascotMood={mascotMood} isDraggingMascot={isDraggingMascot} isSearching={isSearching} mascotDrag={mascotDrag} />
          </div>
          <div className="absolute top-0 z-10 bg-white/95 dark:bg-neutral-900/95 border border-neutral-200 dark:border-neutral-800 px-5 py-3 rounded-2xl shadow-lg max-w-[280px] pointer-events-none text-center">
            <p className="text-[11px] font-extrabold text-neutral-800 dark:text-neutral-200 leading-normal whitespace-pre-line">{mascotBubble}</p>
            <div className="absolute bottom-[-6px] left-1/2 -translate-x-1/2 w-3 h-3 bg-white dark:bg-neutral-900 border-r border-b border-neutral-200 dark:border-neutral-800 rotate-45" />
          </div>
          <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-40 pointer-events-none overflow-visible">
            {(mascotDrag.x !== 0 || mascotDrag.y !== 0) && (
              <line x1="0" y1="0" x2={-mascotDrag.x} y2={-mascotDrag.y} stroke="#3b82f6" strokeWidth="2.5" strokeDasharray="5 5" opacity="0.65" />
            )}
          </svg>
        </div>

        {/* 검색창 */}
        <div className="order-4 w-full space-y-4">
          <div className="relative bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-lg p-2.5 flex items-center gap-3 focus-within:ring-2 focus-within:ring-blue-500/50 transition-all">
            <input type="file" ref={fileInputRef} className="hidden" accept=".xlsx, .xls" onChange={handleFileChange} />
            <button type="button" onClick={() => fileInputRef.current?.click()}
              className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors shrink-0 text-neutral-500 hover:text-neutral-700" title="엑셀 파일 첨부">
              <Paperclip className="w-5 h-5" />
            </button>
            <input type="text"
              placeholder={localAi.isAiActive ? "기능 질문, 실시간 날씨/환율, 엑셀 첨부 자동 분석..." : "지점명, 자재명, 메뉴이름(회계/BOM/급여 등)을 입력하세요..."}
              value={searchQuery} onChange={e => setSearchQuery(e.target.value)} onKeyDown={handleKeyDown}
              className="flex-1 bg-transparent p-2 text-sm text-neutral-800 dark:text-neutral-100 focus:outline-none" />
            {searchQuery.trim() !== "" && (
              <button type="button" onClick={() => { setSearchQuery(""); localAi.setResponse(""); excelUploader.handleReset(); }}
                className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors shrink-0 text-neutral-400 hover:text-neutral-600" title="지우기">
                <X className="w-4 h-4" />
              </button>
            )}
            <div className="relative flex flex-col items-center shrink-0 gap-1">
              <LocalAiToggle
                isAiActive={localAi.isAiActive}
                isDownloading={localAi.isDownloading}
                isSupported={localAi.isSupported}
                progress={localAi.progress}
                statusText={localAi.statusText}
                toggleAi={localAi.toggleAi}
              />
              <button type="button" onClick={handleSearchSubmit}
                disabled={localAi.isAiActive && localAi.isGenerating}
                className="p-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors shadow-md shadow-blue-500/20 disabled:opacity-60"
                title={localAi.isAiActive ? "AI에게 질문하기" : "검색"}>
                {localAi.isAiActive ? <CornerDownLeft className="w-4 h-4" /> : <Search className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* AI 답변 출력 */}
          <LocalAiResultView
            isGenerating={localAi.isGenerating}
            response={localAi.response}
            detectedType={excelUploader.detectedType}
            isUploading={excelUploader.isUploading}
            onUpload={excelUploader.uploadToFirebase}
            onResetExcel={excelUploader.handleReset}
          />

          {/* 퀵 다운로드 패널 (분리된 컴포넌트) */}
          {downloadTriggers && (
            <AiDownloadQuickAction
              downloadTriggers={downloadTriggers}
              viewableLists={viewableLists}
              isExporting={downloads.isExporting}
              hasPermission={hasPermission}
              onDownloadWarehouse={downloads.handleDownloadWarehouse}
              onDownloadAllWarehouses={downloads.handleDownloadAllWarehouses}
              onDownloadExpenses={downloads.handleDownloadExpenses}
              onDownloadJournalEntries={downloads.handleDownloadJournalEntries}
              onDownloadPayrolls={downloads.handleDownloadPayrolls}
              onDownloadAttendance={downloads.handleDownloadAttendance}
              onDownloadLeaves={downloads.handleDownloadLeaves}
              onDownloadSalesOrders={downloads.handleDownloadSalesOrders}
              onDownloadProductionOrders={downloads.handleDownloadProductionOrders}
              onDownloadBOM={downloads.handleDownloadBOM}
              onDownloadClients={downloads.handleDownloadClients}
            />
          )}

          {/* 추천 메뉴 / 바로가기 */}
          <div className="space-y-2 w-full">
            <span className="text-[11px] font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider block text-center sm:text-left">
              {searchQuery.trim() ? "검색 결과" : "추천 빠른 가기"}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 w-full">
              {matchedShortcuts.slice(0, 6).map(shortcut => {
                const isLocked = shortcut.moduleId !== "core" && !(appUser?.activeModules?.[shortcut.moduleId]?.status === "ACTIVE");
                return (
                  <button key={shortcut.name} onClick={() => handleShortcutClick(shortcut)}
                    className="bg-white/80 dark:bg-neutral-900/60 hover:bg-white dark:hover:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 p-3 rounded-xl text-left transition-all hover:scale-[1.02] flex items-center justify-between gap-2 shadow-sm">
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 truncate block">{shortcut.name}</span>
                      <span className="text-[10px] text-neutral-400 dark:text-neutral-500 truncate block mt-0.5">{shortcut.desc}</span>
                    </div>
                    {isLocked
                      ? <Lock className="w-3.5 h-3.5 text-orange-500 shrink-0 bg-orange-100 dark:bg-orange-950/50 p-0.5 rounded" />
                      : <ArrowDown className="w-3 h-3 text-blue-500 -rotate-90 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>

        </div>
      </div>
    </div>
  );
}