"use client";

import Image from "next/image";
import Link from "next/link";
import { useLanguage } from "@/contexts/LanguageContext";

export default function RegisterHeader() {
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
      <h1 className="text-2xl font-bold text-neutral-900 dark:text-white">{t('회사 등록 (대표자)')}</h1>
      <p className="text-neutral-500 text-sm mt-2 text-center">
        {t('새로운 회사의 마스터 계정을 생성합니다.')}<br/>{t('가입 후 직원을 초대할 수 있습니다.')}
      </p>
    </div>
  );
}
