"use client";

import React, { useState, useEffect, useMemo } from "react";
import { X, BookOpen, CheckCircle2, Search } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  ManualModuleKey,
  ManualContentItem,
  getModuleTabs,
  getManualData,
} from "./manual/manualDrawerData";

export type { ManualModuleKey, ManualContentItem };

interface SlideOverManualDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  initialModule?: ManualModuleKey;
}

export default function SlideOverManualDrawer({
  isOpen,
  onClose,
  initialModule = "dashboard",
}: SlideOverManualDrawerProps) {
  const { t } = useLanguage();
  const [selectedModule, setSelectedModule] = useState<ManualModuleKey>(initialModule);
  const [searchTerm, setSearchTerm] = useState("");

  // initialModule 또는 isOpen 변경 시 선택된 탭 동기화
  useEffect(() => {
    if (isOpen) {
      setSelectedModule(initialModule);
      setSearchTerm("");
    }
  }, [initialModule, isOpen]);

  const moduleTabs = useMemo(() => getModuleTabs(t), [t]);
  const manualData = useMemo(() => getManualData(t), [t]);

  if (!isOpen) return null;

  const currentItems = manualData[selectedModule] || manualData.dashboard || [];
  const filteredItems = searchTerm.trim()
    ? currentItems.filter(
        i =>
          i.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
          i.summary.toLowerCase().includes(searchTerm.toLowerCase())
      )
    : currentItems;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="w-full max-w-xl bg-white dark:bg-neutral-900 h-full shadow-2xl flex flex-col border-l border-neutral-200 dark:border-neutral-800 animate-in slide-in-from-right duration-300">
        {/* 헤더 */}
        <div className="p-5 border-b border-neutral-100 dark:border-neutral-800 flex items-center justify-between bg-neutral-50/50 dark:bg-neutral-800/30">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-xl">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                {t("COBIL-ONE 전사 실무 가이드 & 매뉴얼")}
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {t("화면별 상세 업무 프로세스와 비즈니스 규정을 한눈에 확인하세요.")}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 rounded-xl hover:bg-neutral-100 dark:hover:bg-neutral-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 검색 및 탭 바 */}
        <div className="p-4 border-b border-neutral-100 dark:border-neutral-800 space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder={t("매뉴얼 검색 (예: AQL, NCR, OEE, 주52시간...)")}
              className="w-full pl-9 pr-3 py-2 text-xs bg-neutral-100 dark:bg-neutral-800 border-none rounded-xl focus:ring-2 focus:ring-indigo-500 text-neutral-900 dark:text-white placeholder:text-neutral-400"
            />
          </div>

          {/* 모듈 탭 */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
            {moduleTabs.map(tab => {
              const Icon = tab.icon;
              const isSelected = selectedModule === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => {
                    setSelectedModule(tab.key);
                    setSearchTerm("");
                  }}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 whitespace-nowrap transition ${
                    isSelected
                      ? "bg-indigo-600 text-white shadow-xs"
                      : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200 dark:hover:bg-neutral-700"
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${isSelected ? "text-white" : tab.color}`} />
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 본문 매뉴얼 내용 */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {filteredItems.length === 0 ? (
            <div className="p-12 text-center text-neutral-400 text-xs">
              {t("검색 결과와 일치하는 매뉴얼 항목이 없습니다.")}
            </div>
          ) : (
            filteredItems.map(item => (
              <div
                key={item.id}
                className="p-4 bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 rounded-2xl space-y-3"
              >
                <div className="flex items-center justify-between">
                  <h4 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-indigo-500" />
                    {item.title}
                  </h4>
                  {item.badge && (
                    <span className="text-[10px] px-2 py-0.5 bg-indigo-100 text-indigo-700 dark:bg-indigo-900/40 dark:text-indigo-300 font-bold rounded-md">
                      {item.badge}
                    </span>
                  )}
                </div>

                <p className="text-xs text-neutral-600 dark:text-neutral-300 leading-relaxed">
                  {item.summary}
                </p>

                {/* 단계별 절차 */}
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-bold text-neutral-400">{t("📌 업무 처리 순서")}</div>
                  <div className="space-y-1 pl-2">
                    {item.details.map((d, idx) => (
                      <div key={idx} className="text-xs text-neutral-600 dark:text-neutral-300 flex items-start gap-2">
                        <span className="font-mono text-indigo-600 dark:text-indigo-400 font-bold text-[11px]">
                          {idx + 1}.
                        </span>
                        <span>{d}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 실무 팁 */}
                {item.tips && item.tips.length > 0 && (
                  <div className="p-2.5 bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800/40 rounded-xl text-[11px] text-amber-800 dark:text-amber-300 space-y-1">
                    {item.tips.map((tip, idx) => (
                      <div key={idx} className="flex items-center gap-1.5">
                        <span>💡</span>
                        <span>{tip}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* 푸터 */}
        <div className="p-4 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/30 flex items-center justify-between text-xs text-neutral-400">
          <span>COBIL-ONE Enterprise Standard V18.2</span>
          <button
            onClick={onClose}
            className="px-4 py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 font-bold rounded-xl"
          >
            {t("확인 및 닫기")}
          </button>
        </div>
      </div>
    </div>
  );
}
