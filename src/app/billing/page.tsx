"use client"
import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { doc, updateDoc, collection, query, where, onSnapshot } from "firebase/firestore"
import { CreditCard, Check, ShieldCheck, Users, X } from "lucide-react"
import { toast } from "sonner"
import Script from "next/script"

declare global {
  interface Window {
    TossPayments: any;
  }
}

export default function BillingPage() {
  const { appUser } = useAuth()
  const [staffCount, setStaffCount] = useState(0)
  const [selectedPlan, setSelectedPlan] = useState<number>(5)
  const [isUpdatingPlan, setIsUpdatingPlan] = useState(false)
  
  // Toss Payments States
  const [isCheckoutMode, setIsCheckoutMode] = useState(false)
  const [paymentWidgets, setPaymentWidgets] = useState<any>(null)
  
  const getAmount = (plan: number) => {
    if (plan === 5) return 10000
    if (plan === 10) return 18000
    if (plan === 15) return 25000
    return 10000
  }

  useEffect(() => {
    if (!db || !appUser?.company_code) return
    const staffQuery = query(collection(db, "Users"), where("company_code", "==", appUser.company_code))
    const unsubscribe = onSnapshot(staffQuery, (snapshot) => {
      setStaffCount(snapshot.docs.length)
    })
    return () => unsubscribe()
  }, [appUser])

  useEffect(() => {
    if (appUser?.maxStaff) {
      setSelectedPlan(appUser.maxStaff)
    }
  }, [appUser?.maxStaff])

  const handleUpdatePlan = async () => {
    if (!appUser?.company_code || !appUser?.uid) return
    setIsCheckoutMode(true)
  }

  useEffect(() => {
    if (isCheckoutMode && window.TossPayments) {
      const initializeWidgets = async () => {
        try {
          const clientKey = "test_gck_docs_Ovk5rk1EwkEbP0W43n07xlzm"
          const tossPayments = window.TossPayments(clientKey)
          const customerKey = appUser?.uid || "ANONYMOUS"
          const widgets = tossPayments.widgets({ customerKey })
          
          await widgets.setAmount({
            currency: "KRW",
            value: getAmount(selectedPlan),
          })

          await Promise.all([
            widgets.renderPaymentMethods({
              selector: "#payment-method",
              variantKey: "DEFAULT",
            }),
            widgets.renderAgreement({ 
              selector: "#agreement", 
              variantKey: "AGREEMENT" 
            }),
          ])

          setPaymentWidgets(widgets)
        } catch (error) {
          console.error("Failed to initialize Toss Payments:", error)
          toast.error("결제 위젯을 불러오는 데 실패했습니다.")
        }
      }
      initializeWidgets()
    }
  }, [isCheckoutMode, selectedPlan, appUser])

  const handlePaymentRequest = async () => {
    if (!paymentWidgets || !appUser) return
    try {
      setIsUpdatingPlan(true)
      
      const planName = 
        selectedPlan === 15 ? '프리미엄 (15명)' : 
        selectedPlan === 10 ? '스탠다드 (10명)' : 
        '베이직 (5명)'

      const orderId = `order_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
      
      // Store pending payment data in localStorage to retrieve on success
      localStorage.setItem("pending_payment", JSON.stringify({
        orderId,
        selectedPlan,
        amount: getAmount(selectedPlan)
      }))

      await paymentWidgets.requestPayment({
        orderId,
        orderName: `코빌원 ${planName} 구독`,
        successUrl: window.location.origin + "/billing/success",
        failUrl: window.location.origin + "/billing/fail",
        customerEmail: appUser.email || "customer@example.com",
        customerName: appUser.user_name || "고객",
      })
    } catch (error) {
      console.error(error)
      toast.error("결제 요청 중 오류가 발생했습니다.")
      setIsUpdatingPlan(false)
    }
  }

  if (!appUser || appUser.role !== 'master') {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center text-red-500 p-8">접근 권한이 없습니다. 대표자만 접근 가능합니다.</div>
      </div>
    )
  }

  const currentPlanName = 
    appUser?.planType === 'COMPANY_UNLIMITED' ? '엔터프라이즈 (무제한)' : 
    appUser?.planType === 'COMPANY_15' ? '프리미엄 (15명)' : 
    appUser?.planType === 'COMPANY_10' ? '스탠다드 (10명)' : 
    appUser?.planType === 'COMPANY_5' ? '베이직 (5명)' : 
    '무료 (체험판)'

  return (
    <main className="w-full max-w-[75%] mx-auto p-4 md:p-8 space-y-8 pb-20">
      <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 backdrop-blur-md bg-white/30 dark:bg-black/30 p-6 rounded-2xl border border-white/20 dark:border-white/10 shadow-sm">
        <div>
          <h1 className="text-3xl font-bold flex items-center gap-3 bg-gradient-to-br from-neutral-900 to-neutral-500 dark:from-white dark:to-neutral-400 bg-clip-text text-transparent">
            <CreditCard className="w-8 h-8 text-green-500" />
            구독 및 결제 관리
          </h1>
          <p className="text-neutral-500 mt-2 font-medium">현재 이용 중인 요금제를 확인하고 편리하게 변경할 수 있습니다.</p>
        </div>
      </header>

      <div className="grid md:grid-cols-2 gap-6">
        <div className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
          <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-blue-500" />
            현재 이용 중인 요금제
          </h2>
          <div className="bg-neutral-50 dark:bg-neutral-950 p-6 rounded-xl border border-neutral-200 dark:border-neutral-800">
            <div className="text-2xl font-black text-blue-600 dark:text-blue-400 mb-2">
              {currentPlanName}
            </div>
            <p className="text-neutral-500 dark:text-neutral-400 font-medium text-sm">
              재고 관리 및 회사의 모든 주요 기능을 이용할 수 있습니다.
            </p>
          </div>
        </div>

        <div className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
          <h2 className="text-xl font-bold mb-4 flex items-center gap-2">
            <Users className="w-5 h-5 text-purple-500" />
            이용 중인 인원 현황
          </h2>
          <div className="bg-neutral-50 dark:bg-neutral-950 p-6 rounded-xl border border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
            <div>
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-1 font-bold">등록된 직원 수</p>
              <div className="text-3xl font-black text-neutral-900 dark:text-white">
                {staffCount} <span className="text-lg text-neutral-500 font-medium">명</span>
              </div>
            </div>
            <div className="text-right">
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-1 font-bold">요금제 제한</p>
              <div className="text-xl font-bold text-neutral-700 dark:text-neutral-300 mt-2">
                / {appUser?.maxStaff === 9999 ? "무제한" : `${appUser?.maxStaff || 5}명`}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 p-8 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
        <h2 className="text-2xl font-bold mb-6">요금제 변경</h2>
        <div className="grid md:grid-cols-3 gap-6">
          <label className={`block p-6 border-2 rounded-2xl cursor-pointer transition-all ${selectedPlan === 5 ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-neutral-200 dark:border-neutral-800 hover:border-blue-300 dark:hover:border-blue-700'}`}>
            <div className="flex items-center justify-between mb-4">
              <input type="radio" name="plan" checked={selectedPlan === 5} onChange={() => setSelectedPlan(5)} className="w-5 h-5 text-blue-600 focus:ring-blue-500" />
              {selectedPlan === 5 && <Check className="w-6 h-6 text-blue-600 dark:text-blue-400" />}
            </div>
            <div className="text-xl font-bold text-neutral-900 dark:text-white mb-1">베이직 요금제</div>
            <div className="text-neutral-500 mb-4 font-medium text-sm">직원 최대 5명</div>
            <div className="text-2xl font-black text-blue-600 dark:text-blue-400">₩10,000<span className="text-base font-medium text-neutral-500">/월</span></div>
          </label>

          <label className={`block p-6 border-2 rounded-2xl cursor-pointer transition-all ${selectedPlan === 10 ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-neutral-200 dark:border-neutral-800 hover:border-blue-300 dark:hover:border-blue-700'}`}>
            <div className="flex items-center justify-between mb-4">
              <input type="radio" name="plan" checked={selectedPlan === 10} onChange={() => setSelectedPlan(10)} className="w-5 h-5 text-blue-600 focus:ring-blue-500" />
              {selectedPlan === 10 && <Check className="w-6 h-6 text-blue-600 dark:text-blue-400" />}
            </div>
            <div className="text-xl font-bold text-neutral-900 dark:text-white mb-1">스탠다드 요금제</div>
            <div className="text-neutral-500 mb-4 font-medium text-sm">직원 최대 10명</div>
            <div className="text-2xl font-black text-blue-600 dark:text-blue-400">₩18,000<span className="text-base font-medium text-neutral-500">/월</span></div>
          </label>

          <label className={`block p-6 border-2 rounded-2xl cursor-pointer transition-all ${selectedPlan === 15 ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-neutral-200 dark:border-neutral-800 hover:border-blue-300 dark:hover:border-blue-700'}`}>
            <div className="flex items-center justify-between mb-4">
              <input type="radio" name="plan" checked={selectedPlan === 15} onChange={() => setSelectedPlan(15)} className="w-5 h-5 text-blue-600 focus:ring-blue-500" />
              {selectedPlan === 15 && <Check className="w-6 h-6 text-blue-600 dark:text-blue-400" />}
            </div>
            <div className="text-xl font-bold text-neutral-900 dark:text-white mb-1">프리미엄 요금제</div>
            <div className="text-neutral-500 mb-4 font-medium text-sm">직원 최대 15명</div>
            <div className="text-2xl font-black text-blue-600 dark:text-blue-400">₩25,000<span className="text-base font-medium text-neutral-500">/월</span></div>
          </label>
        </div>

        <div className="mt-8 flex flex-col md:flex-row items-center justify-between p-6 bg-neutral-50 dark:bg-neutral-950 rounded-2xl border border-neutral-200 dark:border-neutral-800 gap-4">
          <div>
            <h3 className="font-bold text-lg text-neutral-900 dark:text-white mb-1">15명 이상의 무제한 플랜이 필요하신가요?</h3>
            <p className="text-sm text-neutral-500 font-medium">고객센터로 문의해 주시면 협의 후 관리자가 직접 권한을 부여해 드립니다.</p>
          </div>
          <button 
            onClick={handleUpdatePlan}
            disabled={selectedPlan === appUser.maxStaff}
            className="w-full md:w-auto px-8 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors shadow-lg shadow-blue-500/30 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            결제 진행하기
          </button>
        </div>
      </div>

      {/* Toss Payments Modal */}
      {isCheckoutMode && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-2xl rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="flex items-center justify-between p-4 border-b border-neutral-100 dark:border-neutral-800">
              <h2 className="font-bold text-lg text-neutral-900 dark:text-white">결제하기</h2>
              <button 
                onClick={() => setIsCheckoutMode(false)}
                className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white rounded-full transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-4 custom-scrollbar">
              {/* 결제 UI */}
              <div id="payment-method"></div>
              {/* 이용약관 UI */}
              <div id="agreement"></div>
            </div>

            <div className="p-4 border-t border-neutral-100 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-950">
              <button 
                onClick={handlePaymentRequest}
                disabled={isUpdatingPlan || !paymentWidgets}
                className="w-full py-4 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors shadow-lg disabled:opacity-50"
              >
                {isUpdatingPlan ? "결제 요청 중..." : `${getAmount(selectedPlan).toLocaleString()}원 결제하기`}
              </button>
            </div>
          </div>
        </div>
      )}

      <Script src="https://js.tosspayments.com/v2/standard" strategy="lazyOnload" />
    </main>
  )
}
