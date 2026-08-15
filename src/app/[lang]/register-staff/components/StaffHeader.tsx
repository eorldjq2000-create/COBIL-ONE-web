"use client";

import Image from "next/image";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";

export default function StaffHeader() {
  const { t } = useLanguage();

  return (
    <div className="flex flex-col items-center mb-8">
      <Link href="/">
        <Image 
          src="/logo.png" 
          alt="COBIL-ONE" 
          width={277}
          height={96}
          priority
          className="h-24 w-auto mb-4 object-contain mix-blend-multiply dark:mix-blend-screen dark:invert dark:hue-rotate-180 transition-all cursor-pointer hover:scale-105" 
        />
      </Link>
      <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">{t('직원 가입')}</h1>
      <p className="text-neutral-500 text-sm mt-2 text-center">
        {t('대표자에게 전달받은 회사 코드를 입력하여')}<br/>{t('소속 직원으로 가입합니다.')}
      </p>
    </div>
  );
}
