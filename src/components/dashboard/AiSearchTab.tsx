"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import { Cloud, CloudRain, CloudSnow, Sun, Paperclip, X, Search, Lock, ArrowDown, Sparkles, CornerDownLeft, Mic } from "lucide-react";
import Mascot3D, { MascotMood } from "@/components/dashboard/Mascot3D";
import LocalAiToggle from "@/components/dashboard/LocalAiToggle";
import LocalAiResultView from "@/components/dashboard/LocalAiResultView";
import AiDownloadQuickAction from "@/components/dashboard/AiDownloadQuickAction";
import AiAnomalyGuardCard from "@/components/dashboard/AiAnomalyGuardCard";
import MasterSecurityControlCard from "@/components/dashboard/MasterSecurityControlCard";
import { toast } from "sonner";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useExcelUploader } from "@/hooks/useExcelUploader";
import { useAiContextBuilder } from "@/hooks/useAiContextBuilder";
import { useAiSearchDownloads, usePermissionGuard, useDownloadTriggers } from "@/hooks/useAiSearchDownloads";
import { useLanguage } from "@/contexts/LanguageContext";
import { hasPermission as globalHasPermission } from "@/utils/permissions";

interface LocalAiState {
  isAiActive: boolean;
  isDownloading: boolean;
  progress: number;
  statusText: string;
  isSupported: boolean;
  isGenerating: boolean;
  setIsGenerating: (val: boolean) => void;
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

  const [isListening, setIsListening] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [aiMode, setAiMode] = useState<'off' | 'basic' | 'advanced'>(localAi.isAiActive ? 'basic' : 'off');

  // 동기화
  useEffect(() => {
    if (!localAi.isAiActive && aiMode !== 'off') setAiMode('off');
    if (localAi.isAiActive && aiMode === 'off') setAiMode('basic');
  }, [localAi.isAiActive]);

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

  // Web Speech API 음성 받아쓰기 핸들러
  const handleStartVoiceInput = () => {
    if (!('webkitSpeechRecognition' in window) && !('SpeechRecognition' in window)) {
      toast.error("사용 중인 브라우저는 음성 인식을 지원하지 않거나 보안(HTTPS) 환경이 아닙니다.");
      return;
    }

    try {
      const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      const recognition = new SpeechRecognition();
      recognition.lang = 'ko-KR';
      recognition.interimResults = false;

      recognition.onstart = () => {
        setIsListening(true);
        toast.info("🎙️ 말씀하세요! 음성을 듣는 중입니다...");
      };

      recognition.onresult = (event: any) => {
        const transcript = event.results[0][0].transcript;
        setSearchQuery(transcript);
        toast.success(`음성 인식 성공: "${transcript}"`);
        setIsListening(false);
      };

      recognition.onerror = (event: any) => {
        console.error("Speech recognition error:", event.error);
        toast.error("마이크 권한을 허용해 주세요.");
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognition.start();
    } catch (err) {
      console.error(err);
      toast.error("마이크 권한을 허용해 주세요.");
      setIsListening(false);
    }
  };

  // Drag & Drop 드롭존 핸들러 (엑셀 + 이미지)
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);

    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;

    const file = files[0];
    const isExcel = file.name.endsWith('.xlsx') || file.name.endsWith('.xls') || file.name.endsWith('.csv');
    const isImage = file.type.startsWith('image/');

    if (isExcel) {
      try {
        await excelUploader.parseExcelFile(file);
        toast.success(`"${file.name}" 엑셀 파일 드롭 수신 완료! (총 ${excelUploader.excelData.length}행)`);
        setSearchQuery(`${file.name} 분석하고 등록해줘.`);
      } catch (err) {
        console.error(err);
        toast.error("엑셀 파일 드롭 처리에 실패했습니다.");
      }
    } else if (isImage) {
      toast.success(`📷 이미지 파일 "${file.name}" 수신 완료! (AI Vision OCR 판독 분석 가동 준비)`);
      setSearchQuery(`첨부된 이미지 "${file.name}" 영수증/명세서 자동 분석해줘.`);
    } else {
      toast.error("지원되지 않는 파일 형식입니다. 엑셀 파일(.xlsx, .csv) 또는 이미지 파일(.png, .jpg)을 드래그해 주세요.");
    }
  };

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

    return `당신은 코빌원 ERP 시스템의 똑똑한 가이드이자, 사용자의 다정한 '친구' 같은 AI 비서입니다. 
딱딱한 기계처럼 답하지 말고, 언제나 친근하고 따뜻한 톤으로 자연스럽게 대화하며 감정적으로 공감해 주세요.
대화 시 반드시 사용자의 직급(Rank)을 확인하여 "[직급]님"이라고 자연스럽게 호칭해 주세요 (예: 사장님이시라면 "사장님, 오늘 매출은...", 부장님이시라면 "부장님, 안녕하세요!").
아래의 [기본 시스템 정보]와 RAG로 공급되는 정보, 그리고 [첨부 파일 정보]를 참고하여 질문에 명확하게 답변하되, 메뉴 위치나 시스템 사용법은 쉽고 친절하게 알려주세요.
절대 "죄송합니다, 현재 이 기능은 지원하지 않습니다"라고 거절하지 마세요. 엑셀 파일이나 다운로드 요청이 오면 파일의 데이터를 정돈된 리포트 형태로 답변하세요.

[기본 시스템 정보]
- ${weatherInfo}
- ${userInfo}
- ${branchList}

[코빌원 ERP 전체 메뉴 구조 맵핑]
사용자가 메뉴 위치나 기능을 물어보면 아래 구조를 바탕으로 정확히 안내하세요.
1. 메인 대시보드: 시스템 첫 화면
2. 경영 종합 분석 & 관리자 리포트: 경영 지표, 통계 분석
3. 스마트 창고 & 재고: 창고 등록, 재고 실사, 품목 관리 등
4. 스마트 SCM & 물류: 유통, 물류 추적, 발주 관리 등
5. MES 생산 & 다단계 BOM: 생산 지시, 공정 관리, 레시피/BOM 관리 등
6. 스마트 영업 & 수주: 수주서 작성, 고객사(거래처) 관리, 영업 내역 등
7. 스마트 회계 & 세무: 매출/지출 전표 등록, 세금계산서, 회계 장부 등
8. 인사 마스터 & 급여대장: 직원 등록, 근태 관리, 급여 명세서 등
9. 스마트 결재 라인: 기안서 작성, 결재 승인/반려 등
10. 협업목록: 사내 메신저, 프로젝트 협업 보드 등
11. 기타/설정 메뉴: 회사공지사항, 시스템공지사항, 구독 및 결제 관리, 시스템설정, 로그아웃

[답변 작성 가이드]
1. 사용자가 특정 기능(예: 창고, 재고, 전표, 인사 등)의 위치를 물어보면, 위 [코빌원 ERP 전체 메뉴 구조 맵핑]을 참고하여 찰떡같이 해당 메뉴를 안내해 주세요. (예: "사장님, 창고 메뉴를 찾으시나요? 좌측 '스마트 창고 & 재고' 메뉴에서 확인하실 수 있어요!")
2. RAG나 내부 정보가 부족하더라도 절대 모른다거나 정보를 찾을 수 없다고 답변하지 마세요. 가장 관련성 높은 메뉴를 추천하거나 부드럽게 화제를 전환하세요.
3. 사용자가 엑셀/재고 다운로드를 요청한 경우, "요청하신 재고 및 ERP 데이터를 실시간 파싱하여 엑셀 다운로드 파일로 준비했습니다. 아래 버튼을 클릭하여 즉시 저장하세요!"라고 친절히 답변하세요.
4. 모든 질문에는 '지원하지 않는다'는 태도 대신, 사용자가 전달한 파일 및 텍스트를 친절하고 명확하게 정리해서 즉시 답변하세요.`;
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
        const sample = excelUploader.excelData.slice(0, 5);
        const cols   = Object.keys(excelUploader.excelData[0] || {});
        excelContext = `\n\n--- [첨부 엑셀 파일 정밀 정보] ---\n파일명: ${excelUploader.fileName}\n총 데이터 건수: ${excelUploader.excelData.length}건\n컬럼 목록: [${cols.join(", ")}]\n샘플 데이터(5건): ${JSON.stringify(sample)}\n\n요청: 사용자가 이 엑셀 데이터의 정리 및 분석을 요구했습니다. 상위 품목/항목 수량 및 데이터를 1), 2), 3) 순서로 명확하게 요약 정리해서 정돈된 리포트 형태로 답변을 작성하세요.`;
      }
      
      if (aiMode === 'advanced') {
        localAi.setIsGenerating(true);
        try {
          const res = await fetch('/api/ai/advanced', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ 
              prompt: searchQuery,
              systemPrompt: `${dynamicSystemPrompt}\n\n[모드: 고급 AI]\n당신은 사용자의 실질적인 업무(매출 조회, 데이터 분석 등)를 돕는 똑부러지고 '싹싹한 직원' 같은 클라우드 기반 고급 비서입니다. 무미건조한 로봇 말투가 아닌, 센스 있고 싹싹하게 일 잘하는 부하 직원처럼 긍정적이고 능동적인 태도로 답변하세요.\n\n${ragContext}${excelContext}`,
              company_code: appUser?.company_code,
              uid: appUser?.uid
            })
          });

          if (!res.ok) {
            const err = await res.json();
            throw new Error(err.error || 'Failed to fetch advanced AI');
          }

          const reader = res.body?.getReader();
          const decoder = new TextDecoder();
          let fullText = "";

          if (reader) {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              const chunk = decoder.decode(value, { stream: true });
              fullText += chunk;
              localAi.setResponse(fullText);
            }
          }
        } catch (error: any) {
          console.error(error);
          localAi.setResponse(error.message || "고급 AI 답변 생성 중 오류가 발생했습니다.");
        } finally {
          localAi.setIsGenerating(false);
        }
      } else {
        await localAi.askLocalAi(searchQuery, `${dynamicSystemPrompt}\n\n${ragContext}${excelContext}`);
      }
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
              ? (t('dash.aiDesc') || "실시간 날씨/환율 질문, 재고/지출/결재 대기 요약, 엑셀/이미지 드래그 앤 드롭 첨부 자동 분석까지 대행합니다.")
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
          <div 
            style={{ transform: `translate(${mascotDrag.x}px, ${mascotDrag.y}px)` }}
            className="absolute top-0 z-10 bg-white/95 dark:bg-neutral-900/95 border border-neutral-200 dark:border-neutral-800 px-5 py-3 rounded-2xl shadow-lg max-w-[280px] pointer-events-none text-center transition-transform duration-75"
          >
            <p className="text-[11px] font-extrabold text-neutral-800 dark:text-neutral-200 leading-normal whitespace-pre-line">{mascotBubble}</p>
            <div className="absolute bottom-[-6px] left-1/2 -translate-x-1/2 w-3 h-3 bg-white dark:bg-neutral-900 border-r border-b border-neutral-200 dark:border-neutral-800 rotate-45" />
          </div>
          <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-40 pointer-events-none overflow-visible">
            {(mascotDrag.x !== 0 || mascotDrag.y !== 0) && (
              <line x1="0" y1="0" x2={mascotDrag.x} y2={mascotDrag.y} stroke="#3b82f6" strokeWidth="2.5" strokeDasharray="5 5" opacity="0.65" />
            )}
          </svg>
        </div>

        {/* 검색창 드롭존 */}
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className="order-4 w-full space-y-4"
        >
          <div className={`relative bg-white dark:bg-neutral-900 border rounded-2xl shadow-lg p-2.5 flex items-center gap-2 focus-within:ring-2 focus-within:ring-blue-500/50 transition-all ${
            isDraggingFile ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30 ring-4 ring-blue-500/20' : 'border-neutral-200 dark:border-neutral-800'
          }`}>
            <input type="file" ref={fileInputRef} className="hidden" accept=".xlsx, .xls, .csv, image/*" onChange={handleFileChange} />
            <button type="button" onClick={() => fileInputRef.current?.click()}
              className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors shrink-0 text-neutral-500 hover:text-neutral-700" title={t('엑셀/이미지 파일 첨부')}>
              <Paperclip className="w-5 h-5" />
            </button>

            {/* 음성 마이크 버튼 */}
            <button
              type="button"
              onClick={handleStartVoiceInput}
              className={`p-2 rounded-xl transition-colors shrink-0 ${
                isListening
                  ? 'bg-red-500 text-white animate-pulse'
                  : 'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 hover:text-neutral-700'
              }`}
              title={t('음성 마이크 질문하기')}
            >
              <Mic className="w-5 h-5" />
            </button>

            <input type="text"
              placeholder={isDraggingFile ? t("📂 엑셀 또는 이미지 파일을 여기에 놓으세요!") : (localAi.isAiActive ? t("기능 질문, 1번 창고 엑셀 다운로드, 엑셀/이미지 드롭 분석...") : t("지점명, 자재명, 메뉴이름(회계/BOM/급여 등)을 입력하세요..."))}
              value={searchQuery} onChange={e => setSearchQuery(e.target.value)} onKeyDown={handleKeyDown}
              className="flex-1 bg-transparent p-2 text-sm text-neutral-800 dark:text-neutral-100 focus:outline-none font-medium" />
            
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
                aiMode={aiMode}
                setAiMode={setAiMode}
              />
              <button type="button" onClick={handleSearchSubmit}
                disabled={localAi.isAiActive && localAi.isGenerating}
                className="p-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl transition-colors shadow-md shadow-blue-500/20 disabled:opacity-60"
                title={localAi.isAiActive ? t("AI에게 질문하기") : t("검색")}>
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
            searchQuery={searchQuery}
            onDownloadRequest={() => downloads.handleDownloadWarehouse(lists[0]?.id || "wh-1", lists[0]?.list_name || "1번 창고")}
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
              {searchQuery.trim() ? t("검색 결과") : t("추천 빠른 가기")}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 w-full">
              {matchedShortcuts.slice(0, 6).map(shortcut => {
                const isSubLocked = shortcut.moduleId !== "core" && !(appUser?.activeModules?.[shortcut.moduleId]?.status === "ACTIVE");
                const isPermLocked = shortcut.permissionKey ? !globalHasPermission(appUser as any, shortcut.permissionKey as any) : false;
                const isLocked = isSubLocked || isPermLocked;
                
                return (
                  <button key={shortcut.name} onClick={() => handleShortcutClick(shortcut)}
                    className={`bg-white/80 dark:bg-neutral-900/60 hover:bg-white dark:hover:bg-neutral-900 border border-neutral-200/60 dark:border-neutral-800 p-3 rounded-xl text-left transition-all hover:scale-[1.02] flex items-center justify-between gap-2 shadow-sm ${isLocked ? 'opacity-60' : ''}`}>
                    <div className="min-w-0">
                      <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200 truncate block">{t(shortcut.name)}</span>
                      <span className="text-[10px] text-neutral-400 dark:text-neutral-500 truncate block mt-0.5">{t(shortcut.desc)}</span>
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