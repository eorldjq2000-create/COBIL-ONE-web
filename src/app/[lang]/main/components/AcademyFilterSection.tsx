"use client";

import { useLanguage } from "@/contexts/LanguageContext";

interface AcademyFilterSectionProps {
  isLocationFallback: boolean;
  selectedTarget: string;
  setSelectedTarget: (target: string) => void;
  selectedCategory: string;
  setSelectedCategory: (cat: string) => void;
  currentRadius: number;
  filteredCount: number;
}

const TARGET_TABS = ['전체', '초등', '중등', '고등'];
const CATEGORY_TABS = ['전체', '국어', '수학', '영어', '과학', '예체능'];

export default function AcademyFilterSection({
  isLocationFallback,
  selectedTarget,
  setSelectedTarget,
  selectedCategory,
  setSelectedCategory,
  currentRadius,
  filteredCount,
}: AcademyFilterSectionProps) {
  const { t } = useLanguage();

  return (
    <div className="p-5 border-b border-white/5 bg-slate-900/30">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-base font-bold text-slate-200">{t('내 주변 학원 추천')}</h2>
        {isLocationFallback && (
          <span className="text-[10px] font-bold text-amber-400 bg-amber-400/10 border border-amber-400/20 px-2 py-0.5 rounded">
            {t('임시 위치(강남)')}
          </span>
        )}
      </div>

      <div className="space-y-3">
        <div>
          <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1.5">
            {t('학년 구분')}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {TARGET_TABS.map((tab) => (
              <button
                key={tab}
                onClick={() => setSelectedTarget(tab)}
                className={`px-3 py-1 text-xs font-medium rounded-lg border transition-all cursor-pointer ${
                  selectedTarget === tab
                    ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-200'
                    : 'bg-white/5 border-white/5 text-slate-400 hover:text-slate-200'
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="text-[10px] font-semibold text-slate-500 uppercase tracking-wider block mb-1.5">
            {t('과목 분야')}
          </span>
          <div className="flex flex-wrap gap-1.5">
            {CATEGORY_TABS.map((cat) => (
              <button
                key={cat}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-1 text-xs font-medium rounded-lg border transition-all cursor-pointer ${
                  selectedCategory === cat
                    ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-200'
                    : 'bg-white/5 border-white/5 text-slate-400 hover:text-slate-200'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between text-[11px] text-slate-500">
        <span>{t('검색 반경:')}<strong className="text-slate-400">{currentRadius === 99999 ? '전국' : `${currentRadius}km`}</strong></span>
        <span>{t('추천 개수:')}<strong className="text-slate-400">{filteredCount}{t('개')}</strong></span>
      </div>
    </div>
  );
}
