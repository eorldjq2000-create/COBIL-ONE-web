"use client";

import { useLanguage } from "@/contexts/LanguageContext";

interface MainHeaderProps {
  userName: string;
  userRole: string;
  onLogout: () => void;
}

export default function MainHeader({
  userName,
  userRole,
  onLogout,
}: MainHeaderProps) {
  const { t } = useLanguage();

  return (
    <header className="z-20 h-16 shrink-0 flex items-center justify-between px-6 border-b border-white/5 bg-slate-900/60 backdrop-blur-md">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-indigo-500 to-purple-600 flex items-center justify-center shadow-md">
          <svg
            className="w-4 h-4 text-white"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2.5"
              d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
            />
          </svg>
        </div>
        <span className="text-lg font-bold bg-clip-text text-transparent bg-gradient-to-r from-slate-100 to-indigo-200">
          {t('클래스파인')}
        </span>
      </div>

      <div className="flex items-center gap-4">
        <div className="hidden sm:flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-full bg-white/5 border border-white/5">
          <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 animate-pulse" />
          <span>
            {userName} ({userRole})
          </span>
        </div>
        <button
          onClick={onLogout}
          className="text-xs font-medium text-slate-400 hover:text-slate-200 py-1.5 px-3 rounded-lg hover:bg-white/5 transition-all cursor-pointer"
        >
          {t('로그아웃')}
        </button>
      </div>
    </header>
  );
}
