"use client"
import { useRouter } from "next/navigation"
import { XCircle } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext";

export default function FailPage() {
    const { t } = useLanguage();
  const router = useRouter()

  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center p-4 text-center">
      <XCircle className="w-20 h-20 text-red-500 mb-6" />
      <h1 className="text-3xl font-bold text-neutral-900 dark:text-white mb-2">{t('결제 실패')}</h1>
      <p className="text-neutral-500 mb-8 font-medium">{t('결제 과정에서 문제가 발생했습니다. 다시 시도해주세요.')}</p>
      <button 
        onClick={() => router.replace("/billing")}
        className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors"
      >
        {t('요금제 페이지로 돌아가기')}</button>
    </div>
  )
}
