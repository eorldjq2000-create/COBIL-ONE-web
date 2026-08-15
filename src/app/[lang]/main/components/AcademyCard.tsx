"use client";

import { useLanguage } from "@/contexts/LanguageContext";
import { Academy } from "@/hooks/useMainDashboard";

interface AcademyCardProps {
  academy: Academy;
  onSelect: (academy: Academy) => void;
  onShare: (e: React.MouseEvent, academy: Academy) => void;
}

export default function AcademyCard({
  academy,
  onSelect,
  onShare,
}: AcademyCardProps) {
  const { t } = useLanguage();

  const cardStyle = academy.is_premium
    ? 'border-amber-500/25 bg-gradient-to-tr from-amber-500/5 to-slate-900/60 hover:border-amber-500/40 hover:shadow-amber-500/5 shadow-[0_0_15px_rgba(245,158,11,0.02)]'
    : 'border-white/5 bg-slate-900/40 hover:border-indigo-500/20 hover:shadow-indigo-500/2 shadow-sm';

  return (
    <div
      onClick={() => onSelect(academy)}
      className={`relative p-5 rounded-2xl border transition-all duration-300 hover:scale-[1.01] flex flex-col justify-between cursor-pointer group ${cardStyle}`}
    >
      {academy.is_premium && (
        <span className="absolute top-4 right-4 flex items-center gap-1 text-[10px] font-bold text-amber-400 bg-amber-400/10 border border-amber-400/20 px-2 py-0.5 rounded-full uppercase tracking-wider">
          {t('★ 추천 학원')}
        </span>
      )}

      <div>
        <div className="flex items-center gap-2 mb-2">
          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-800 text-slate-300">
            {academy.target}
          </span>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-300">
            {academy.category}
          </span>
        </div>

        <h3 className="text-sm font-bold text-slate-100 group-hover:text-indigo-300 transition-colors tracking-tight">
          {academy.name}
        </h3>
      </div>

      <div className="mt-4 pt-3 border-t border-white/5 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-500">
          {t('내 위치에서')}{' '}
          <strong className="text-indigo-400 font-bold">
            {academy.distance?.toFixed(1)}km
          </strong>
        </span>

        <div className="flex items-center gap-2">
          <button
            onClick={(e) => onShare(e, academy)}
            className="p-1.5 rounded-lg bg-white/5 hover:bg-indigo-500/20 hover:text-indigo-300 border border-white/5 text-slate-400 transition-all cursor-pointer"
            title={t('학부모/학생에게 공유하기')}
          >
            <svg
              className="w-4 h-4"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2"
                d="M8.684 10.742l4.884-2.441m0 7.398l-4.884-2.441m5.917-4.957a3 3 0 11-6 0 3 3 0 016 0zm-6 8a3 3 0 11-6 0 3 3 0 016 0zm6-8a3 3 0 11-6 0 3 3 0 016 0z"
              />
            </svg>
          </button>
          <span className="text-[10px] font-bold text-indigo-400 group-hover:translate-x-1 duration-300 flex items-center gap-0.5">
            {t('방문하기')}
            <svg
              className="w-3 h-3"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth="2.5"
                d="M9 5l7 7-7 7"
              />
            </svg>
          </span>
        </div>
      </div>
    </div>
  );
}
