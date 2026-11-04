"use client"

import { useState, useRef, useEffect } from "react"
import { Sparkles, AlertCircle, HelpCircle, ChevronDown, Check } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import { doc, onSnapshot } from "firebase/firestore"
import { db } from "@/lib/firebase"
import { toast } from "sonner"

interface LocalAiToggleProps {
  isAiActive: boolean
  isDownloading: boolean
  isSupported: boolean
  progress: number
  statusText: string
  toggleAi: () => void
  aiMode: 'off' | 'basic' | 'advanced'
  setAiMode: (mode: 'off' | 'basic' | 'advanced') => void
}

export default function LocalAiToggle({
  isAiActive,
  isDownloading,
  isSupported,
  progress,
  statusText,
  toggleAi,
  aiMode,
  setAiMode,
}: LocalAiToggleProps) {
  const { t } = useLanguage();
  const [isOpen, setIsOpen] = useState(false);
  const [hasGeminiKey, setHasGeminiKey] = useState<boolean>(true);
  
  const dropdownRef = useRef<HTMLDivElement>(null);

  // 전역 API 키 유무 감지
  useEffect(() => {
    const unsub = onSnapshot(doc(db, "public_config", "api_status"), (docSnap) => {
      if (docSnap.exists()) {
        setHasGeminiKey(docSnap.data().has_gemini_key ?? false);
      } else {
        setHasGeminiKey(false);
      }
    });
    return () => unsub();
  }, []);

  // 동기화
  useEffect(() => {
    if (!isAiActive && aiMode !== 'off') setAiMode('off');
    if (isAiActive && aiMode === 'off') setAiMode('basic');
  }, [isAiActive]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelectMode = (mode: 'off' | 'basic' | 'advanced') => {
    if (mode === 'advanced' && !hasGeminiKey) {
      toast.error(t("현재 고급 AI가 점검 중입니다."));
      setIsOpen(false);
      return;
    }
    if (mode === 'off' && isAiActive) toggleAi();
    if (mode !== 'off' && !isAiActive) toggleAi();
    setAiMode(mode);
    setIsOpen(false);
  };

  return (
    <div className="flex flex-col items-center gap-1 relative" ref={dropdownRef}>
      {/* 돋보기 위 AI ON/OFF 드롭다운 버튼 영역 */}
      <div className="flex items-center justify-center gap-1">
        {isSupported ? (
          <div className="relative flex items-center gap-1 group">
            <button
              type="button"
              onClick={() => setIsOpen(!isOpen)}
              disabled={isDownloading}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold transition-all duration-300 border whitespace-nowrap ${
                isAiActive
                  ? "bg-blue-600 text-white border-blue-500 shadow-sm shadow-blue-500/30"
                  : "bg-neutral-100 dark:bg-neutral-800 text-neutral-500 dark:text-neutral-400 border-neutral-200 dark:border-neutral-700 hover:text-neutral-600"
              } ${isDownloading ? "opacity-60 cursor-wait" : "hover:opacity-90"}`}
            >
              <Sparkles className="w-3 h-3" />
              <span>{aiMode === 'advanced' ? t("고급 AI") : aiMode === 'basic' ? t("기본 AI") : "AI OFF"}</span>
              <ChevronDown className={`w-3 h-3 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
            </button>

            {/* 설명 툴팁 아이콘 */}
            <div className="relative group/tooltip flex items-center justify-center cursor-help">
              <HelpCircle className="w-3.5 h-3.5 text-neutral-400 hover:text-blue-500 transition-colors" />
              
              {/* 툴팁 팝업 */}
              <div className="absolute bottom-full right-0 mb-2 w-56 p-3 bg-white dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl shadow-xl opacity-0 invisible group-hover/tooltip:opacity-100 group-hover/tooltip:visible transition-all z-50 text-left pointer-events-none">
                <p className="text-[11px] font-bold text-neutral-800 dark:text-neutral-200 mb-1 flex items-center gap-1">
                  {t("AI 모드 안내")}
                </p>
                <div className="text-[10px] text-neutral-500 dark:text-neutral-400 space-y-1.5 leading-relaxed">
                  <p><b className="text-blue-600 dark:text-blue-400">{t("기본 AI (1토큰):")}</b><br/>{t("빠른 일상 질문 및 단순 데이터 요약에 적합합니다.")}</p>
                  <p><b className="text-purple-600 dark:text-purple-400">{t("고급 AI (10토큰):")}</b><br/>{t("복잡한 엑셀 데이터 분석, 다단계 추론이 필요할 때 사용하세요.")}</p>
                </div>
                <div className="absolute -bottom-1.5 right-1 w-3 h-3 bg-white dark:bg-neutral-800 border-b border-r border-neutral-200 dark:border-neutral-700 rotate-45" />
              </div>
            </div>

            {/* 드롭다운 메뉴 */}
            {isOpen && (
              <div className="absolute bottom-full right-0 mb-2 w-32 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-xl py-1 z-50 overflow-hidden animate-in fade-in slide-in-from-bottom-2">
                <button
                  onClick={() => handleSelectMode('basic')}
                  className="w-full flex items-center justify-between px-3 py-2 text-left text-[11px] font-bold hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                >
                  <span className="text-blue-600 dark:text-blue-400">
                    {t("기본 AI")}
                  </span>
                  {aiMode === 'basic' && <Check className="w-3.5 h-3.5 text-blue-500" />}
                </button>
                <button
                  onClick={() => handleSelectMode('advanced')}
                  className="w-full flex items-center justify-between px-3 py-2 text-left text-[11px] font-bold hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                >
                  <span className={`text-purple-600 dark:text-purple-400 ${!hasGeminiKey ? 'opacity-50' : ''}`}>
                    {t("고급 AI")} {!hasGeminiKey && <span className="text-[9px] text-red-500 ml-1">({t("점검 중")})</span>}
                  </span>
                  {aiMode === 'advanced' && <Check className="w-3.5 h-3.5 text-purple-500" />}
                </button>
                <div className="h-px bg-neutral-100 dark:bg-neutral-800 my-1" />
                <button
                  onClick={() => handleSelectMode('off')}
                  className="w-full flex items-center justify-between px-3 py-2 text-left text-[11px] font-medium text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                >
                  <span>{t("사용 안 함")}</span>
                  {aiMode === 'off' && <Check className="w-3.5 h-3.5 text-neutral-500" />}
                </button>
              </div>
            )}
          </div>
        ) : (
          <span className="flex items-center gap-1 text-[9px] text-amber-500 font-bold">
            <AlertCircle className="w-2.5 h-2.5" />
            {t('미지원')}</span>
        )}
      </div>

      {/* 모델 다운로드 진행률 바 */}
      {isDownloading && (
        <div className="w-24 space-y-0.5 absolute top-full mt-1">
          <div className="w-full h-1 bg-blue-100 dark:bg-blue-900/40 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 rounded-full transition-all duration-300 ease-out"
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="text-[9px] text-blue-500 font-bold text-center block">{progress}%</span>
        </div>
      )}
    </div>
  )
}
