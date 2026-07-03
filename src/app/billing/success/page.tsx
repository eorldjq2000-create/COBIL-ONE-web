"use client"
import { useEffect, useState, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import { CheckCircle2, Loader2, XCircle } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/contexts/AuthContext"

function SuccessContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const { appUser } = useAuth()
  
  const [status, setStatus] = useState<"loading" | "success" | "fail">("loading")
  const [errorMessage, setErrorMessage] = useState("")

  useEffect(() => {
    const confirmPayment = async () => {
      const paymentKey = searchParams.get("paymentKey")
      const orderId = searchParams.get("orderId")
      const amount = searchParams.get("amount")

      if (!paymentKey || !orderId || !amount) {
        setStatus("fail")
        setErrorMessage("결제 정보가 올바르지 않습니다.")
        return
      }

      if (appUser === undefined) return; // Wait for auth init

      // Retrieve pending payment info
      const pendingData = localStorage.getItem("pending_payment")
      let selectedPlan = 5
      let planType = "BASIC"
      let billingCycle = "MONTHLY"
      if (pendingData) {
        try {
          const parsed = JSON.parse(pendingData)
          selectedPlan = parsed.selectedPlan
          if (parsed.planType) planType = parsed.planType
          if (parsed.billingCycle) billingCycle = parsed.billingCycle
        } catch (e) {}
      }

      try {
        const response = await fetch("/api/payments/toss/confirm", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            paymentKey,
            orderId,
            amount: Number(amount),
            companyCode: appUser?.company_code || "",
            userId: appUser?.uid || "",
            selectedPlan,
            planType,
            billingCycle
          })
        })

        if (!response.ok) {
          const data = await response.json()
          throw new Error(data.error || "결제 승인에 실패했습니다.")
        }

        setStatus("success")
        localStorage.removeItem("pending_payment")
        
        setTimeout(() => {
          router.replace("/billing")
        }, 3000)

      } catch (error: any) {
        setStatus("fail")
        setErrorMessage(error.message)
      }
    }

    confirmPayment()
  }, [searchParams, appUser, router])

  return (
    <div className="min-h-[70vh] flex flex-col items-center justify-center p-4 text-center">
      {status === "loading" && (
        <>
          <Loader2 className="w-16 h-16 text-blue-500 animate-spin mb-6" />
          <h1 className="text-2xl font-bold text-neutral-900 dark:text-white mb-2">결제를 승인하고 있습니다</h1>
          <p className="text-neutral-500">창을 닫거나 새로고침하지 마세요.</p>
        </>
      )}

      {status === "success" && (
        <>
          <CheckCircle2 className="w-20 h-20 text-green-500 mb-6" />
          <h1 className="text-3xl font-bold text-neutral-900 dark:text-white mb-2">결제가 완료되었습니다!</h1>
          <p className="text-neutral-500 mb-8 font-medium">요금제가 성공적으로 변경되었습니다. 잠시 후 구독 페이지로 이동합니다.</p>
          <button 
            onClick={() => router.replace("/billing")}
            className="px-6 py-3 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 font-bold rounded-xl transition-colors"
          >
            돌아가기
          </button>
        </>
      )}

      {status === "fail" && (
        <>
          <XCircle className="w-20 h-20 text-red-500 mb-6" />
          <h1 className="text-3xl font-bold text-neutral-900 dark:text-white mb-2">결제 승인 실패</h1>
          <p className="text-neutral-500 mb-8 font-medium">{errorMessage}</p>
          <button 
            onClick={() => router.replace("/billing")}
            className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors"
          >
            요금제 페이지로 돌아가기
          </button>
        </>
      )}
    </div>
  )
}

export default function SuccessPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center">로딩 중...</div>}>
      <SuccessContent />
    </Suspense>
  )
}
