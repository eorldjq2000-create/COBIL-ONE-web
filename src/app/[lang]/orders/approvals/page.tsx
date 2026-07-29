"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";

export default function OrdersApprovalsRedirect() {
    const { t } = useLanguage();
  const router = useRouter();
  useEffect(() => { router.replace("/sales?tab=order-approvals"); }, []);
  return <div className="p-8 text-center text-gray-400">{t('페이지를 이동하는 중입니다...')}</div>;
}
