"use client"
import { useRouter } from "next/navigation"
import { CheckCircle2 } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext";

export default function SuccessPage() {
    const { t } = useLanguage();
  const router = useRouter()

  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center p-4 text-center">
      <CheckCircle2 className="w-20 h-20 text-green-500 mb-6" />
      <h1 className="text-3xl font-bold text-neutral-900 dark:text-white mb-2">{t('결제가 완료되었습니다!')}</h1>
      <p className="text-neutral-500 mb-8 font-medium">{t('요금제가 성공적으로 변경되었습니다. 감사합니다.')}</p>
      <button 
        onClick={() => router.replace("/billing")}
        className="px-6 py-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 font-bold rounded-xl transition-colors"
      >
        {t('돌아가기')}</button>
    </div>
  )
}
