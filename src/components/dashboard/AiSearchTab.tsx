"use client";

import { useMemo, useState, useEffect, useRef } from "react";
import { Cloud, CloudRain, CloudSnow, Sun, Paperclip, X, Search, Lock, ArrowDown, Sparkles, CornerDownLeft, FileSpreadsheet } from "lucide-react";
import Mascot3D, { MascotMood } from "@/components/dashboard/Mascot3D";
import LocalAiToggle from "@/components/dashboard/LocalAiToggle";
import LocalAiResultView from "@/components/dashboard/LocalAiResultView";
import { toast } from "sonner";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useExcelUploader } from "@/hooks/useExcelUploader";
import { useAiContextBuilder } from "@/hooks/useAiContextBuilder";
import * as XLSX from "xlsx";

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

  const [isExporting, setIsExporting] = useState<string | null>(null);

  // 사용자의 다운로드 및 백업 의도 분석 (Fuzzy)
  const downloadTriggers = useMemo(() => {
    if (!searchQuery.trim()) return null;
    const queryLower = searchQuery.toLowerCase().trim();
    const isDownloadIntent = /(다운로드|백업|다운|엑셀|excel|내려|받게|저장)/.test(queryLower);
    if (!isDownloadIntent) return null;

    // 1. 창고 목록 중 매칭되는 창고가 있는지 확인
    const matchedWarehouse = lists.find(l => queryLower.includes(l.list_name.toLowerCase()));
    // 2. 세무/지출/비용 언급 여부 확인
    const hasTaxIntent = /(세무|지출|비용|돈|회계)/.test(queryLower);
    // 3. 창고라는 글자만 있고 특정 창고명이 없을 때 전체 창고 백업으로 판정
    const allWarehouses = queryLower.includes("창고") && !matchedWarehouse;

    return {
      warehouse: matchedWarehouse || null,
      allWarehouses,
      tax: hasTaxIntent
    };
  }, [searchQuery, lists]);

  const handleDownloadWarehouse = async (listId: string, listName: string) => {
    const cc = appUser?.company_code;
    if (!cc) return;
    setIsExporting(listId);
    try {
      const snap = await getDocs(collection(db, "Companies", cc, "Lists", listId, "Items"));
      const items = snap.docs.map(doc => {
        const d = doc.data();
        return {
          "자재 ID": doc.id,
          "자재명": d.item_name || "",
          "현재고": d.quantity || 0,
          "안전재고": d.safety_stock || 0,
          "단위": d.unit || "개",
          "위치/구역": d.location || "",
          "최종수정": d.updated_at ? new Date(d.updated_at.seconds * 1000).toLocaleString() : ""
        };
      });

      if (items.length === 0) {
        toast.error(`"${listName}" 창고에 자재 데이터가 없습니다.`);
        return;
      }

      const ws = XLSX.utils.json_to_sheet(items);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "자재목록");
      XLSX.writeFile(wb, `[자재백업]_${listName}_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success(`"${listName}" 자재 내역 엑셀 다운로드 완료!`);
    } catch (e) {
      console.error(e);
      toast.error("자재 데이터 로드에 실패했습니다.");
    } finally {
      setIsExporting(null);
    }
  };

  const handleDownloadExpenses = async () => {
    const cc = appUser?.company_code;
    if (!cc) return;
    setIsExporting("expenses");
    try {
      const snap = await getDocs(collection(db, "Companies", cc, "Expenses"));
      const expenses = snap.docs.map(doc => {
        const d = doc.data();
        return {
          "전표 ID": doc.id,
          "지출일자": d.date || "",
          "구분": d.category === "FIXED" ? "고정비" : "변동비",
          "항목명": d.name || "",
          "지출금액": d.amount || 0,
          "비고": d.memo || "",
          "지점 ID": d.branch_id || "본사/공용"
        };
      });

      if (expenses.length === 0) {
        toast.error("다운로드할 세무/지출 내역이 없습니다.");
        return;
      }

      const ws = XLSX.utils.json_to_sheet(expenses);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "세무지출내역");
      XLSX.writeFile(wb, `[세무백업]_지출내역_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast.success("세무/지출 백업 엑셀 다운로드 완료!");
    } catch (e) {
      console.error(e);
      toast.error("세무 데이터 로드에 실패했습니다.");
    } finally {
      setIsExporting(null);
    }
  };

  const [branches, setBranches] = useState<string[]>([]);

  useEffect(() => {
    const loadBranches = async () => {
      if (!appUser?.company_code) return;
      try {
        const snap = await getDocs(collection(db, "Companies", appUser.company_code, "Branches"));
        const branchNames = snap.docs.map(doc => doc.data().branch_name as string).filter(Boolean);
        setBranches(branchNames);
      } catch (e) {
        console.error("AI 지점 목록 로드 실패:", e);
      }
    };
    loadBranches();
  }, [appUser?.company_code]);

  // 3D 마스코트의 생명주기를 완벽히 보존하기 위해 단일 DOM을 사용하고 CSS order로 순서를 제어합니다.

  // 동적 시스템 프롬프트 조립 (프로필, 지점목록, ERP 메뉴 컨텍스트 주입)
  const dynamicSystemPrompt = useMemo(() => {
    const weatherInfo = weather 
      ? `현재 본사 날씨 정보: [위치: ${weather.location}], [상태: ${weather.status}], [온도: ${weather.temp}°C] 입니다.` 
      : "현재 본사 날씨 정보: 실시간 날씨 데이터가 수집되지 않았습니다.";

    const userInfo = appUser 
      ? `로그인 프로필: 이름은 [${appUser.user_name || '사원'}], 직급은 [${appUser.rank || '사원'}], 역할은 [${appUser.role || '사원'}] 입니다. 본사 코드는 [${appUser.company_code || '무소속'}] 입니다.`
      : "로그인 프로필: 로그인 정보가 없습니다.";

    const branchList = branches.length > 0
      ? `등록된 지점 목록: [본사], ${branches.map(b => `[${b}]`).join(', ')}`
      : "등록된 지점 목록: [본사]만 존재합니다.";

    const menuInfo = `사용 가능한 전체 ERP 메뉴 목록:
1. 스마트 영업 & 수주: 주문서 접수, 수주/발주 등록, 주문서 현황, 발주 결재함, 확정 발주 관리, 수금 관리
2. 스마트 회계 & 세무: 지출 현황 (캘린더), 총계정원장 (장부), 일반전표 관리, 금융/세무 통합관리
3. 생산 & 다단계 BOM: 다단계 BOM 등록, 생산 공정 관리, 생산 완료 및 실적
4. 스마트 인사 & 급여: 근태 모니터링, 급여 및 대장, 연차 및 휴가, 임직원 권한
5. 다목적 전자결재: 기안서, 휴가신청서 등 결재 기안 및 승인 대기함 관리`;

    return `너는 코빌원(COBILONE) ERP 시스템의 최첨단 AI 기능 안내 및 현재 시스템 정보 도우미야.
아래의 [실시간 시스템 컨텍스트 정보]를 완전히 파악하고, 사용자의 질문에 맞춰 팩트에 입각하여 정확하게 대답해줘.

[실시간 시스템 컨텍스트 정보]
- ${userInfo}
- - ${weatherInfo}
- - ${branchList}
- - ${menuInfo}

[답변 원칙]
1. 사용자가 날씨를 물어보면 위의 [실시간 날씨 정보] 및 RAG 데이터를 기반으로 도시별 날씨를 상세하게 안내해줘.
2. 사용자가 지점 목록이나 사용 가능한 기능(메뉴)을 물어보면 위의 [지점 목록] 및 [ERP 메뉴 목록]에 입각하여 정확하게 대답해줘.
3. 사용자가 직급이나 역할, 본사코드를 물어보면 위의 [로그인 사용자 정보]에 입각하여 본인의 프로필을 답해줘.
4. 코빌원의 세부 ERP 기능 사용법을 질문하면 위치(메뉴 경로)와 사용 방법을 핵심만 3~5문장 이내로 친절하게 한국어로 대답해줘.
5. 코빌원 ERP 범위를 벗어나는 일반 교양, 역사, 뉴스, 트렌드, 정보 등 대시보드 외 질문에는 제공된 [* [실시간 인터넷 웹 검색 결과 (참고자료)]] 컨텍스트를 바탕으로 사실에 입각하여 성실하고 친절하게 한국어로 대답해줘.`;
  }, [weather, appUser, branches]);

  // AI ON: ERP 질문 전송 / AI OFF: 메뉴 바로가기
  const handleSearchSubmit = async () => {
    if (!searchQuery.trim()) return;

    if (localAi.isAiActive) {
      localAi.setResponse("");
      // 1. 비동기 5대 정보 RAG 수급 실행 (로딩 중 상태는 isGenerating이 관리함)
      const ragContext = await contextBuilder.buildAiContext(searchQuery);

      // 2. 엑셀 파일 첨부 시 파싱 샘플 컨텍스트 결합
      let excelContext = "";
      if (excelUploader.excelData.length > 0) {
        const sample = excelUploader.excelData.slice(0, 3);
        const cols = Object.keys(excelUploader.excelData[0] || {});
        excelContext = `\n\n--- [첨부 엑셀 파일 정보] ---\n파일명: ${excelUploader.fileName}\n데이터 건수: ${excelUploader.excelData.length}건\n컬럼 구조: [${cols.join(', ')}]\n상위 3개 행 샘플: ${JSON.stringify(sample)}\n\n사용자가 이 파일의 업로드나 분석을 요구했습니다. 데이터 컬럼명과 샘플 내용을 확인하여 '자재 목록', '일반전표', '거래처 목록' 3개 중 하나로 대형 분류를 정확히 판별하고 한국어로 설명과 함께 알려줘.`;
      }

      const finalSystemPrompt = `${dynamicSystemPrompt}\n\n${ragContext}${excelContext}`;

      // 3. 로컬 AI 엔진 질의 전송
      await localAi.askLocalAi(searchQuery, finalSystemPrompt);
    } else {
      if (matchedShortcuts.length > 0) handleShortcutClick(matchedShortcuts[0]);
    }
  };

  // AI 답변 완료 시 엑셀 데이터 성격 분류 판독
  useEffect(() => {
    if (localAi.response && !localAi.isGenerating) {
      const res = localAi.response;
      if (res.includes("자재 목록")) {
        excelUploader.setDetectedType("items");
      } else if (res.includes("일반전표")) {
        excelUploader.setDetectedType("entries");
      } else if (res.includes("거래처 목록")) {
        excelUploader.setDetectedType("clients");
      }
    }
  }, [localAi.response, localAi.isGenerating]);

  // 엑셀 파일 인풋 변경 핸들러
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
    if (e.key === "Enter") { e.preventDefault(); handleSearchSubmit(); }
  };

  // 날씨 파티클 캐싱
  const rainParticles = useMemo(() => Array.from({ length: 30 }).map(() => ({
    left: Math.random() * 100, top: -50 + Math.random() * 20, delay: Math.random() * 1.5, duration: 0.6 + Math.random() * 0.4
  })), []);
  const snowParticles = useMemo(() => Array.from({ length: 30 }).map(() => ({
    left: Math.random() * 100, top: -30 + Math.random() * 20, delay: Math.random() * 3, duration: 2.5 + Math.random() * 1.5, scale: 0.5 + Math.random() * 0.7
  })), []);
  const mistLayers = useMemo(() => Array.from({ length: 4 }).map((_, i) => ({
    left: Math.random() * 80, top: Math.random() * 80, width: 180 + Math.random() * 220, height: 120 + Math.random() * 120, delay: i * 2.5
  })), []);
  const sunSparkles = useMemo(() => Array.from({ length: 25 }).map(() => ({
    left: Math.random() * 100, top: 20 + Math.random() * 65, delay: Math.random() * 4.5, duration: 3.5 + Math.random() * 2.0, scale: 0.4 + Math.random() * 0.8
  })), []);

  return (
    <div className="relative w-full flex-1 flex flex-col items-center justify-start p-8 pt-16 transition-all duration-300">
      {/* 날씨 배경 파티클 */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden z-0">
        {weather?.status === '비' && rainParticles.map((p, i) => (
          <div key={`rain-${i}`} className="rain-line" style={{ left: `${p.left}%`, top: `${p.top}px`, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s` }} />
        ))}
        {weather?.status === '눈' && snowParticles.map((p, i) => (
          <div key={`snow-${i}`} className="snow-dot" style={{ left: `${p.left}%`, top: `${p.top}px`, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s`, transform: `scale(${p.scale})` }} />
        ))}
        {weather?.status === '흐림' && mistLayers.map((p, i) => (
          <div key={`mist-${i}`} className="mist-cloud-layer" style={{ left: `${p.left}%`, top: `${p.top}%`, width: `${p.width}px`, height: `${p.height}px`, animationDelay: `${p.delay}s` }} />
        ))}
        {weather?.status === '맑음' && (
          <>
            <div className="absolute top-10 right-10 w-64 h-64 bg-orange-200/15 dark:bg-orange-500/5 rounded-full filter blur-3xl animate-pulse" />
            {sunSparkles.map((p, i) => (
              <div key={`sparkle-${i}`} className="sun-sparkle" style={{ left: `${p.left}%`, top: `${p.top}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s`, transform: `scale(${p.scale})` }} />
            ))}
          </>
        )}
      </div>

      <div className="w-full max-w-4xl flex flex-col items-center justify-center space-y-3 z-10">
        {/* 날씨 배지 */}
        {weather && (
          <div className="order-1 z-10 flex items-center gap-2 bg-white/60 dark:bg-neutral-900/60 backdrop-blur-md px-4 py-2 rounded-full border border-neutral-200/50 dark:border-neutral-800 text-xs font-bold shadow-sm">
            <span key={`${weather.location}_${weather.temp}`} className="weather-text-fade flex items-center gap-1.5 text-neutral-800 dark:text-neutral-200">
              {weather.status === '비' && <CloudRain className="w-4 h-4 text-blue-500 animate-bounce" />}
              {weather.status === '눈' && <CloudSnow className="w-4 h-4 text-sky-400 animate-spin" style={{ animationDuration: '6s' }} />}
              {weather.status === '흐림' && <Cloud className="w-4 h-4 text-neutral-400 animate-pulse" />}
              {weather.status === '맑음' && <Sun className="w-4 h-4 text-orange-500 animate-spin" style={{ animationDuration: '10s' }} />}
              <span>{weather.location || "현재위치"} • {weather.status} {weather.temp}°C</span>
            </span>
          </div>
        )}

        {/* 타이틀 */}
        <div className="order-2 text-center space-y-2">
          <h2 className="text-2xl font-black text-neutral-800 dark:text-white flex items-center justify-center gap-2">
            {localAi.isAiActive
              ? <><Sparkles className="w-6 h-6 text-blue-500 animate-pulse" /> 코빌원 AI 업무 비서</>
              : "무엇이든 검색해 보세요"
            }
          </h2>
          <p className="text-xs text-neutral-400 dark:text-neutral-500">
            {localAi.isAiActive
              ? "실시간 날씨/환율 질문, 재고/지출/결재 대기 요약, 엑셀 첨부 자동 등록까지 대행합니다."
              : "창고 지점, 자재 목록, 인사/회계 사이드바 메뉴 등 코빌원의 모든 위치로 이동할 수 있습니다."}
          </p>
        </div>

        {/* 마스코트 (3D Canvas 왜곡과 깨짐 방지: 검색결과를 전혀 가리지 않도록 결과 표출 시 완전히 우측 바깥 경계인 md:translate-x-[490px]로 쫓아냄!) */}
        <div className={`relative flex flex-col items-center justify-center w-full max-w-md z-20 order-3 mt-1 -mb-[72px] transition-transform duration-[800ms] cubic-bezier(0.16, 1, 0.3, 1) will-change-transform ${
          isSearching 
            ? "translate-y-[420px] md:translate-x-[490px] translate-x-0" 
            : (!localAi.isAiActive
                ? "translate-y-[82px] md:translate-x-[270px] translate-x-0"
                : "translate-y-0 translate-x-0")
        }`}>
          <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-40 h-40 pointer-events-none overflow-visible">
            {(mascotDrag.x !== 0 || mascotDrag.y !== 0) && (
              <path d={`M 80 80 Q ${80 + mascotDrag.x / 2} ${80 + mascotDrag.y / 2} ${80 + mascotDrag.x} ${80 + mascotDrag.y}`} stroke="#3b82f6" strokeWidth="3.5" strokeDasharray="4 4" fill="transparent" className="opacity-70" />
            )}
          </svg>
          <div ref={dragContainerRef} onPointerDown={handlePointerDown} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp}
            style={{ transform: `translate(${mascotDrag.x}px, ${mascotDrag.y}px) scale(${1 + Math.min(0.2, Math.hypot(mascotDrag.x, mascotDrag.y) / 450)})`, touchAction: 'none' }}
            className="relative cursor-grab active:cursor-grabbing select-none flex flex-col items-center justify-center">
            <div className="relative -mb-4 bg-white dark:bg-neutral-800 px-4 py-2.5 rounded-2xl shadow-lg text-xs font-bold text-neutral-800 dark:text-neutral-100 border border-neutral-100 dark:border-neutral-700 text-center leading-snug max-w-[340px] select-none pointer-events-none whitespace-normal break-keep z-30">
              {mascotBubble}
              <div className="absolute -bottom-[7px] left-1/2 -translate-x-1/2 w-3 h-3 bg-white dark:bg-neutral-800 border-r border-b border-neutral-100 dark:border-neutral-700 rotate-45 z-20" />
            </div>
            <Mascot3D mascotMood={mascotMood} isDraggingMascot={isDraggingMascot} isSearching={isSearching} />
          </div>
        </div>

        {/* 검색 영역 (마스코트가 transform으로 이동하는 범위를 고려하여 고정된 order-4 순서 유지) */}
        <div className="order-4 w-full max-w-4xl space-y-2.5 pt-16">
          
          {/* 엑셀 파일 파싱 완료 뱃지 */}
          {excelUploader.fileName && (
            <div className="flex items-center gap-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50 px-3 py-1.5 rounded-xl text-xs text-emerald-700 dark:text-emerald-400 font-bold w-fit animate-in slide-in-from-top-1">
              <FileSpreadsheet className="w-4 h-4" />
              <span>{excelUploader.fileName} ({excelUploader.excelData.length}행 파싱 완료)</span>
              <button type="button" onClick={excelUploader.handleReset} className="hover:text-emerald-900 dark:hover:text-emerald-200 transition">
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 검색바 */}
          <div className="relative bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-lg p-2.5 flex items-center gap-3 focus-within:ring-2 focus-within:ring-blue-500/50 transition-all">
            <input 
              type="file" 
              ref={fileInputRef} 
              className="hidden"
              accept=".xlsx, .xls"
              onChange={handleFileChange} 
            />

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

            {/* 돋보기 위 AI 토글 + 검색 버튼 묶음 */}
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

          {/* LocalAiResultView: AI 답변 출력 및 자동 업로드 버튼 연계 */}
          <LocalAiResultView 
            isGenerating={localAi.isGenerating} 
            response={localAi.response} 
            detectedType={excelUploader.detectedType}
            isUploading={excelUploader.isUploading}
            onUpload={excelUploader.uploadToFirebase}
            onResetExcel={excelUploader.handleReset}
          />

          {/* 실시간 백업 및 다운로드 퀵 액션 연동 */}
          {downloadTriggers && (
            <div className="w-full mt-2 p-4 rounded-xl border border-blue-500/20 bg-blue-50/30 dark:bg-blue-950/20 backdrop-blur-md flex flex-col sm:flex-row justify-between items-center gap-3 animate-in fade-in slide-in-from-bottom-2 duration-300">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-blue-100 dark:bg-blue-900/40 flex items-center justify-center shrink-0">
                  <FileSpreadsheet className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                </div>
                <div className="min-w-0">
                  <h4 className="text-xs font-bold text-neutral-800 dark:text-neutral-200">데이터 백업/다운로드 퀵 액션</h4>
                  <p className="text-[10px] text-neutral-400 dark:text-neutral-500 truncate mt-0.5">요청한 엑셀 데이터를 즉석 생성하여 다운로드합니다.</p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2 w-full sm:w-auto shrink-0 justify-end">
                {/* 특정 창고 엑셀 다운로드 */}
                {(downloadTriggers.warehouse || downloadTriggers.allWarehouses) && (
                  lists.filter(l => downloadTriggers.allWarehouses || l.list_name.toLowerCase().includes(downloadTriggers.warehouse?.list_name.toLowerCase() || "")).map(l => (
                    <button
                      key={l.list_id}
                      onClick={() => handleDownloadWarehouse(l.list_id, l.list_name)}
                      disabled={isExporting !== null}
                      className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all"
                    >
                      {isExporting === l.list_id ? "생성중..." : `📥 ${l.list_name} 받기`}
                    </button>
                  ))
                )}
                {/* 세무/지출 엑셀 다운로드 */}
                {downloadTriggers.tax && (
                  <button
                    onClick={handleDownloadExpenses}
                    disabled={isExporting !== null}
                    className="flex-1 sm:flex-none flex items-center justify-center gap-1 px-3 py-1.5 text-[10px] font-bold text-white bg-pink-600 hover:bg-pink-700 disabled:bg-neutral-400 rounded-lg shadow-sm transition-all"
                  >
                    {isExporting === "expenses" ? "생성중..." : "📥 세무내역 받기"}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* 추천 메뉴 / 바로가기 */}
          <div className="space-y-2 w-full">
            <span className="text-[11px] font-bold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider block text-center sm:text-left">
              {searchQuery.trim() ? "검색 결과" : "추천 빠른 가기"}
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 w-full">
              {matchedShortcuts.slice(0, 6).map((shortcut) => {
                const isLocked = shortcut.moduleId !== "core" && !(appUser?.activeModules?.[shortcut.moduleId]?.status === "ACTIVE")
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
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
