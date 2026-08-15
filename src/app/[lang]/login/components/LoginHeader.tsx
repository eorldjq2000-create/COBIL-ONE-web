"use client";

import Image from "next/image";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";

export function LoginHeader() {
  const { t } = useLanguage();

  return (
    <div className="flex flex-col items-center mb-8">
      <Link href="/">
        <Image 
          src="/logo.png" 
          alt="COBIL-ONE" 
          width={369} 
          height={128} 
          priority 
          className="h-32 w-auto mb-4 object-contain mix-blend-multiply dark:mix-blend-screen dark:invert dark:hue-rotate-180 transition-all cursor-pointer hover:scale-105" 
        />
      </Link>
      <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">{t('로그인')}</h1>
      <p className="text-neutral-500 text-sm mt-2 text-center">
        {t('통합 재고 관리 시스템에 오신 것을 환영합니다.')}
      </p>
    </div>
  );
}
