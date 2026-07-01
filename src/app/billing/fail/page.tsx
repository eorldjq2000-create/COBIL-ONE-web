"use client"
import { useSearchParams, useRouter } from "next/navigation"
import { XCircle } from "lucide-react"
import { Suspense } from "react"

function FailContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  
  const code = searchParams.get("code")
  const message = searchParams.get("message")

  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center p-4 text-center">
      <XCircle className="w-20 h-20 text-red-500 mb-6" />
      <h1 className="text-3xl font-bold text-neutral-900 dark:text-white mb-2">결제에 실패했습니다</h1>
      <p className="text-neutral-500 mb-2 font-medium">
        {message || "알 수 없는 오류가 발생했습니다."}
      </p>
      {code && (
        <p className="text-xs text-neutral-400 mb-8 font-mono">
          에러 코드: {code}
        </p>
      )}
      <button 
        onClick={() => router.replace("/billing")}
        className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors"
      >
        요금제 페이지로 돌아가기
      </button>
    </div>
  )
}

export default function FailPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center">로딩 중...</div>}>
      <FailContent />
    </Suspense>
  )
}
