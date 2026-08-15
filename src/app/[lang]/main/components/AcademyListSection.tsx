"use client";

import { useLanguage } from "@/contexts/LanguageContext";
import { Academy } from "@/hooks/useMainDashboard";
import AcademyCard from "./AcademyCard";

interface AcademyListSectionProps {
  loading: boolean;
  filteredAcademies: Academy[];
  onSelectAcademy: (academy: Academy) => void;
  onShareAcademy: (e: React.MouseEvent, academy: Academy) => void;
}

export default function AcademyListSection({
  loading,
  filteredAcademies,
  onSelectAcademy,
  onShareAcademy,
}: AcademyListSectionProps) {
  const { t } = useLanguage();

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-3 custom-scrollbar">
      {loading ? (
        Array.from({ length: 4 }).map((_, idx) => (
          <div
            key={idx}
            className="p-5 rounded-2xl border border-white/5 bg-white/5 animate-pulse h-28"
          />
        ))
      ) : filteredAcademies.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <svg
            className="w-10 h-10 text-slate-600 mb-3"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="1.5"
              d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <p className="text-sm font-semibold text-slate-400">{t('학원을 찾지 못했습니다.')}</p>
          <p className="text-xs text-slate-500 mt-1">{t('필터 조건을 완화해 보거나 반경을 넓혀 보세요.')}</p>
        </div>
      ) : (
        filteredAcademies.map((ac) => (
          <AcademyCard
            key={ac.academy_id}
            academy={ac}
            onSelect={onSelectAcademy}
            onShare={onShareAcademy}
          />
        ))
      )}
    </div>
  );
}
