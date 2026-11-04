"use client";

import React, { useState, useEffect } from "react";
import { X, Sliders, Check } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { DashboardWidgetVisibility } from "./useCustomDashboardData";
import ModalPortal from '@/components/common/ModalPortal';
import { buildWidgetOptions, type WidgetOption } from "./customWidgetOptions";

interface CustomWidgetConfigModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentVisibility: DashboardWidgetVisibility;
  onSave: (newVisibility: DashboardWidgetVisibility) => Promise<void>;
  isSaving: boolean;
}

export function CustomWidgetConfigModal({
  isOpen,
  onClose,
  currentVisibility,
  onSave,
  isSaving,
}: CustomWidgetConfigModalProps) {
  const { t } = useLanguage();
  const [config, setConfig] = useState<DashboardWidgetVisibility>(currentVisibility);

  useEffect(() => {
    if (isOpen) {
      setConfig(currentVisibility);
    }
  }, [isOpen, currentVisibility]);

  if (!isOpen) return null;

  const widgetOptions: WidgetOption[] = buildWidgetOptions(t);

  const handleToggle = (key: keyof DashboardWidgetVisibility) => {
    setConfig(prev => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSave = async () => {
    await onSave(config);
    onClose();
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl w-full max-w-xl p-6 space-y-6 shadow-2xl animate-in zoom-in-95 duration-200 max-h-[90vh] flex flex-col">
        {/* 헤더 */}
        <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-4">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-indigo-50 dark:bg-indigo-900/30 rounded-xl text-indigo-600 dark:text-indigo-400">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                {t("커스텀 대시보드 위젯 설정")}
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {t("대시보드에 노출할 핵심 모듈 위젯을 자유롭게 선택하세요.")}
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

        {/* 위젯 목록 리스트 */}
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 divide-y divide-neutral-100 dark:divide-neutral-800/40">
          {widgetOptions.map(opt => {
            const isEnabled = config[opt.key];
            const Icon = opt.icon;

            return (
              <div
                key={opt.key}
                onClick={() => handleToggle(opt.key)}
                className={`pt-2.5 first:pt-0 flex items-center justify-between p-3 rounded-2xl cursor-pointer transition border ${
                  isEnabled
                    ? "bg-neutral-50 dark:bg-neutral-800/60 border-neutral-200 dark:border-neutral-700"
                    : "bg-transparent border-transparent opacity-60 hover:opacity-100 hover:bg-neutral-50 dark:hover:bg-neutral-800/30"
                }`}
              >
                <div className="flex items-center gap-3">
                  <div className={`p-2.5 rounded-xl ${opt.color}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="text-sm font-bold text-neutral-900 dark:text-white">
                      {opt.label}
                    </div>
                    <div className="text-xs text-neutral-500 dark:text-neutral-400">
                      {opt.desc}
                    </div>
                  </div>
                </div>

                {/* 토글 스위치 버튼 */}
                <div
                  className={`w-12 h-6.5 rounded-full flex items-center p-1 transition-colors ${
                    isEnabled ? "bg-indigo-600" : "bg-neutral-300 dark:bg-neutral-700"
                  }`}
                >
                  <div
                    className={`bg-white w-4.5 h-4.5 rounded-full shadow-sm transform transition-transform ${
                      isEnabled ? "translate-x-5.5" : "translate-x-0"
                    }`}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* 하단 저장/취소 버튼 */}
        <div className="flex items-center justify-end gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition"
          >
            {t("취소")}
          </button>
          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="flex items-center gap-1.5 px-5 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl shadow-md transition disabled:opacity-50"
          >
            <Check className="w-4 h-4" />
            {isSaving ? t("저장 중...") : t("위젯 구성 저장")}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
