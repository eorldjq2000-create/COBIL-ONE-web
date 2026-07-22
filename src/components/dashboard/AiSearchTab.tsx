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

import { useLanguage } from "@/contexts/LanguageContext";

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
아래의 [기본 시스템 정보]와 RAG로 공급되는 정보가 질문과 관련 있다면 참고하여 답변하세요.
만약 시스템 정보에 없는 일반적인 지식이나 대화가 필요하다면, 당신의 풍부한 LLM 지식을 활용하여 유연하고 사람처럼 자연스럽게 대답해주세요. "제공된 정보가 없다"고 거절하지 말고, 아는 한도 내에서 최대한 친절히 설명해주세요.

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
1. 날씨 질문 시 [기본 시스템 정보]의 날씨를 우선 안내하되, 다른 지역 날씨 등 정보가 부족하면 일반 LLM 지식으로 대처하세요.
2. 지점·메뉴 질문 시 [지점 목록] 및 [ERP 메뉴 목록]에 입각하여 정확하게 안내하세요.
3. 프로필 질문 시 [로그인 사용자 정보] 기반으로 친근하게 답변하세요.
4. ERP 기능 사용법은 핵심만 3~5문장 이내 한국어로 친절하게.
5. 이전 대화 내용을 기억하지 못했다고 사용자가 물어보면, "이제부터는 한 세션당 최대 20개의 대화(최근 10번의 주고받음)를 기억할 수 있도록 업데이트 되었습니다! 단, 우측 하단의 AI 스위치를 껐다 켜거나 페이지를 새로고침하면 기억이 초기화됩니다."라고 친절하게 설명해주세요.
6. 만약 사용자가 '매출', '수익', '재고', '오늘 얼마 벌었지' 등 실시간 ERP 데이터 조회를 요청하면, "아직 제가 실시간 매출이나 재고 데이터를 직접 조회할 권한이 없습니다. 관련 메뉴(매출 현황, 재무 대시보드 등)를 직접 확인해주세요."라고 친절하게 안내하세요. 절대 엉뚱하게 날씨 이야기를 하지 마세요.
7. 기타 모든 일반적인 질문(일상 대화, 상식 등)은 당신의 지식을 바탕으로 풍부하고 유연하게 대답하세요.`;
  }, [weather, appUser, branches]);

  // AI ON: ERP 질문 전송 / AI OFF: 메뉴 바로가기
  const handleSearchSubmit = async () => {
    if (!searchQuery.trim()) return;
    if (localAi.isGenerating || contextBuilder.isProcessing) {
      toast.warning("현재 답변을 생성 중입니다. 잠시만 기다려주세요.");
      return;
    }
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

  const { t } = useLanguage();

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
            {localAi.isAiActive ? <><Sparkles className="w-6 h-6 text-blue-500 animate-pulse" /> {t('dash.aiTitle') || "코빌원 AI 업무 비서"}</> : (t('dash.searchTitle') || "무엇이든 검색해 보세요")}
          </h2>
          <p className="text-xs text-neutral-400 dark:text-neutral-500">
            {localAi.isAiActive
              ? (t('dash.aiDesc') || "실시간 날씨/환율 질문, 재고/지출/결재 대기 요약, 엑셀 첨부 자동 등록까지 대행합니다.")
              : (t('dash.searchDesc') || "창고 지점, 자재 목록, 인사/회계 사이드바 메뉴 등 코빌원의 모든 위치로 이동할 수 있습니다.")}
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
            <Mascot3D mascotMood={mascotMood} isDraggingMascot={isDraggingMascot} isSearching={isSearching} mascotDrag={mascotDrag} isAiActive={localAi?.isAiActive} />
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
              className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors shrink-0 text-neutral-500 hover:text-neutral-700" title={t('엑셀 파일 첨부')}>
              <Paperclip className="w-5 h-5" />
            </button>
            <input type="text"
              placeholder={localAi.isAiActive ? "기능 질문, 실시간 날씨/환율, 엑셀 첨부 자동 분석..." : "지점명, 자재명, 메뉴이름(회계/BOM/급여 등)을 입력하세요..."}
              value={searchQuery} onChange={e => setSearchQuery(e.target.value)} onKeyDown={handleKeyDown}
              className="flex-1 bg-transparent p-2 text-sm text-neutral-800 dark:text-neutral-100 focus:outline-none" />
            {searchQuery.trim() !== "" && (
              <button type="button" onClick={() => { setSearchQuery(""); localAi.setResponse(""); excelUploader.handleReset(); }}
                className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors shrink-0 text-neutral-400 hover:text-neutral-600" title={t('지우기')}>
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