"use client";

import { useState } from "react";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";

export function LoginSignupActions() {
  const { t, lang } = useLanguage();
  const langPrefix = lang ? `/${lang.toLowerCase()}` : '';
  const [showSignupOptions, setShowSignupOptions] = useState(false);

  return (
    <div className="mt-8 pt-6 border-t border-neutral-100 dark:border-neutral-800 flex flex-col gap-3">
      {!showSignupOptions ? (
        <button
          onClick={() => setShowSignupOptions(true)}
          className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-xl shadow-md hover:shadow-lg transition-all text-center"
        >
          {t('회원가입')}
        </button>
      ) : (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-300 flex flex-col gap-3">
          <Link 
            href={`${langPrefix}/register`} 
            className="w-full py-3 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-bold rounded-xl shadow-md hover:shadow-lg transition-all text-center"
          >
            {t('새로운 회사 등록 (대표자 가입)')}
          </Link>
          <Link 
            href={`${langPrefix}/register-staff`} 
            className="w-full py-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-medium rounded-xl transition-colors text-center"
          >
            {t('초대 코드로 가입 (직원용)')}
          </Link>
          <button 
            onClick={() => setShowSignupOptions(false)}
            className="mt-2 text-sm text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 transition-colors"
          >
            {t('취소')}
          </button>
        </div>
      )}
    </div>
  );
}
