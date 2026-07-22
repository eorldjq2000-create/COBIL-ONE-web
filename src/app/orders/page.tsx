"use client";
// 기존 /orders 경로를 /sales 로 리다이렉트
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";

export default function OrdersRedirect() {
    const { t } = useLanguage();
  const router = useRouter();
  useEffect(() => { router.replace("/sales?tab=orders"); }, []);
  return <div className="p-8 text-center text-gray-400">{t('페이지를 이동하는 중입니다...')}</div>;
}
