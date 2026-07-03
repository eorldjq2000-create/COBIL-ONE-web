"use client"
import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { doc, updateDoc, collection, query, where, onSnapshot } from "firebase/firestore"
import { CreditCard, Check, Flame, Loader2, Info, X } from "lucide-react"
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
  const [selectedPlan, setSelectedPlan] = useState<string>("PRO")
  const [isUpdatingPlan, setIsUpdatingPlan] = useState(false)
  const [isAnnual, setIsAnnual] = useState(true) // Toggle for Annual/Monthly
  
  // Toss Payments States
  const [isCheckoutMode, setIsCheckoutMode] = useState(false)
  const [paymentWidgets, setPaymentWidgets] = useState<any>(null)
  
  const getAmount = (plan: string, annual: boolean) => {
    // Base monthly prices
    const monthlyBasic = 25000;
    const monthlyPro = 40000;
    const monthlyPremium = 80000;

    let baseMonthly = 0;
    if (plan === "BASIC") baseMonthly = monthlyBasic;
    if (plan === "PRO") baseMonthly = monthlyPro;
    if (plan === "PREMIUM") baseMonthly = monthlyPremium;

    if (baseMonthly === 0) return 0;

    if (annual) {
      // 20% discount for annual
      return baseMonthly * 12 * 0.8;
    } else {
      return baseMonthly;
    }
  }

  const getPlanNumber = (plan: string) => {
    if (plan === "BASIC") return 5
    if (plan === "PRO") return 10
    if (plan === "PREMIUM") return 15
    return 1
  }

  useEffect(() => {
    if (!db || !appUser?.company_code) return
    const staffQuery = query(collection(db, "Users"), where("company_code", "==", appUser.company_code))
    const unsubscribe = onSnapshot(staffQuery, (snapshot) => {
      setStaffCount(snapshot.docs.length)
    })
    return () => unsubscribe()
  }, [appUser])

  const currentPlan = 
    appUser?.planType?.includes('15') || appUser?.planType === 'COMPANY_UNLIMITED' ? 'PREMIUM' :
    appUser?.planType?.includes('10') ? 'PRO' :
    appUser?.planType?.includes('5') ? 'BASIC' : 'FREE';

  useEffect(() => {
    if (appUser?.planType) {
      setSelectedPlan(currentPlan)
    }
  }, [appUser?.planType])

  const handleUpdatePlan = async (planKey: string) => {
    if (!appUser?.company_code || !appUser?.uid) return
    
    if (planKey === "FREE") {
      toast.info("무료 요금제는 기본 제공됩니다. 다른 요금제를 선택해주세요.");
      return;
    }

    setSelectedPlan(planKey)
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
            value: getAmount(selectedPlan, isAnnual),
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
  }, [isCheckoutMode, selectedPlan, isAnnual, appUser])

  const handlePaymentRequest = async () => {
    if (!paymentWidgets || !appUser) return
    try {
      setIsUpdatingPlan(true)
      
      const planName = 
        selectedPlan === 'PREMIUM' ? '프리미엄' : 
        selectedPlan === 'PRO' ? '프로' : '베이직'

      const cycleName = isAnnual ? '(연간)' : '(월간)'

      const orderId = `order_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
      
      localStorage.setItem("pending_payment", JSON.stringify({
        orderId,
        selectedPlan: getPlanNumber(selectedPlan),
        amount: getAmount(selectedPlan, isAnnual),
        planType: selectedPlan,
        billingCycle: isAnnual ? 'YEARLY' : 'MONTHLY'
      }))

      await paymentWidgets.requestPayment({
        orderId,
        orderName: `코빌원 ${planName} ${cycleName} 구독`,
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

  const plans = [
    {
      id: "FREE",
      name: "프리",
      description: "코빌원의 모든 기능을 무료로 체험",
      monthlyPrice: "무료",
      annualPrice: "1개월 무료 체험",
      discount: "",
      buttonText: "무료 라이선스 받기",
      features: [
        "창고(폴더) 1개 생성 제한",
        "자재 품목 최대 100개 등록",
        "사용자 1명 (직원 추가 불가)",
        "개인용 기본 캘린더",
        "데이터 암호화 백업",
        "기본 이메일 기술 지원"
      ],
      isPopular: false,
      color: "border-gray-200",
      buttonColor: "border-gray-300 text-gray-700 hover:bg-gray-50",
      textColor: "text-gray-900",
    },
    {
      id: "BASIC",
      name: "베이직",
      description: "월 2만원대로 시작하는 스마트한 관리",
      monthlyPrice: "월 25,000원",
      annualPrice: "240,000원 / 1년 (20% 할인)",
      discount: "20% 할인",
      originalPrice: "월 300,000원",
      buttonText: "베이직 구매",
      features: [
        "창고(폴더) 최대 3개 생성",
        "자재 품목 최대 200개 등록",
        "사용자 최대 5명 초대 가능",
        "대표님 전용 캘린더",
        "엑셀 일괄 업로드 지원",
        "데이터 암호화 백업",
        "일반 기술 지원 (이메일)"
      ],
      isPopular: false,
      color: "border-gray-200",
      buttonColor: "border-blue-500 text-blue-600 hover:bg-blue-50",
      textColor: "text-gray-900",
    },
    {
      id: "PRO",
      name: "프로",
      description: "강력한 기능으로 효율적인 관리",
      monthlyPrice: "월 40,000원",
      annualPrice: "384,000원 / 1년 (20% 할인)",
      discount: "20% 할인",
      originalPrice: "월 480,000원",
      buttonText: "프로 구매",
      features: [
        "창고(폴더) 최대 10개 생성",
        "자재 품목 최대 1,000개 등록",
        "사용자 최대 10명 초대 가능",
        "대표님 전용 캘린더",
        "스마트 바코드/QR 스캐너",
        "엑셀 완벽 지원 (업/다운로드)",
        "데이터 암호화 백업",
        "우선 기술 지원 (채팅/이메일)"
      ],
      isPopular: true,
      color: "border-blue-500 shadow-xl scale-105 z-10",
      buttonColor: "bg-blue-600 text-white hover:bg-blue-700 border-transparent",
      textColor: "text-gray-900",
    },
    {
      id: "PREMIUM",
      name: "프리미엄",
      description: "제한 없는 활용과 최고의 지원",
      monthlyPrice: "월 80,000원",
      annualPrice: "768,000원 / 1년 (20% 할인)",
      discount: "20% 할인",
      originalPrice: "월 960,000원",
      buttonText: "프리미엄 구매",
      features: [
        "창고(폴더) 최대 25개 생성",
        "자재 품목 최대 3,000개 등록",
        "사용자 최대 15명 초대 가능",
        "대표님 전용 캘린더",
        "스마트 바코드/QR 스캐너",
        "엑셀 완벽 지원 (업/다운로드)",
        "발주(Order) 시스템 개방",
        "데이터 암호화 백업",
        "최우선 VIP 기술 지원"
      ],
      isPopular: false,
      color: "border-gray-200",
      buttonColor: "border-blue-500 text-blue-600 hover:bg-blue-50",
      textColor: "text-gray-900",
    }
  ];

  return (
    <main className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-8 pb-20">
      <Script src="https://js.tosspayments.com/v1/payment-widget" strategy="beforeInteractive" />
      
      {!isCheckoutMode ? (
        <>
          <div className="text-center space-y-6 mb-12">
            <h1 className="text-4xl font-bold text-gray-900 dark:text-white tracking-tight">요금제 안내</h1>
            <p className="text-xl text-gray-500 dark:text-gray-400">코빌원의 강력한 재고 관리 기능을 만나보세요.</p>
            
            {/* Monthly / Annual Toggle */}
            <div className="flex justify-center items-center mt-6">
              <div className="bg-gray-100 dark:bg-neutral-800 p-1.5 rounded-full inline-flex relative shadow-inner">
                <button
                  onClick={() => setIsAnnual(false)}
                  className={`relative z-10 px-6 py-2.5 rounded-full text-sm font-bold transition-all duration-300 ${!isAnnual ? 'text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'}`}
                >
                  월간 결제
                </button>
                <button
                  onClick={() => setIsAnnual(true)}
                  className={`relative z-10 px-6 py-2.5 rounded-full text-sm font-bold transition-all duration-300 flex items-center gap-2 ${isAnnual ? 'text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 hover:text-gray-700 dark:text-gray-400 dark:hover:text-gray-200'}`}
                >
                  연간 결제
                  <span className="bg-red-500 text-white text-[10px] px-2 py-0.5 rounded-full font-black absolute -top-3 -right-3 shadow-sm">20% 할인</span>
                </button>
                <div 
                  className="absolute top-1.5 bottom-1.5 w-[110px] bg-white dark:bg-neutral-700 rounded-full transition-transform duration-300 shadow-sm border border-gray-200 dark:border-neutral-600"
                  style={{ transform: isAnnual ? 'translateX(105px)' : 'translateX(0)', width: isAnnual ? '118px' : '98px' }}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-col lg:flex-row items-center lg:items-stretch justify-center gap-6 lg:gap-4 mt-8 px-4 lg:pt-4">
            {plans.map((plan) => (
              <div 
                key={plan.id}
                className={`relative flex flex-col w-full max-w-sm lg:w-[300px] bg-white dark:bg-neutral-900 rounded-2xl border-2 p-6 transition-all duration-300 ${plan.color}`}
              >
                {plan.isPopular && (
                  <div className="absolute -top-4 left-1/2 -translate-x-1/2 z-20">
                    <div className="bg-gradient-to-r from-purple-500 to-blue-500 text-white text-xs font-bold px-4 py-1.5 rounded-full flex items-center gap-1 shadow-lg whitespace-nowrap">
                      <Flame className="w-4 h-4 text-orange-300" /> 가장 많이 선택
                    </div>
                  </div>
                )}
                {plan.id === currentPlan && (
                  <div className="absolute top-4 right-4">
                    <span className="bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400 text-xs font-bold px-2.5 py-1 rounded-full border border-green-200 dark:border-green-800">
                      현재 사용 중
                    </span>
                  </div>
                )}
                
                <div className="mb-6 mt-2">
                  <h3 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">{plan.name}</h3>
                  <p className="text-sm text-gray-500 dark:text-gray-400 min-h-[40px]">{plan.description}</p>
                </div>

                <div className="mb-6 border-b border-gray-100 dark:border-neutral-800 pb-6 h-[140px] flex flex-col justify-end">
                  {plan.id !== "FREE" && isAnnual ? (
                    <div className="flex flex-col items-start mb-1 animate-in fade-in w-full">
                      <span className="text-sm text-gray-400 line-through">월 {(getAmount(plan.id, false) * 12).toLocaleString()}원</span>
                      <div className={`text-3xl font-extrabold ${plan.textColor} dark:text-white mt-1 mb-2`}>
                        {getAmount(plan.id, true).toLocaleString()}원
                        <span className="text-sm text-gray-500 font-normal ml-1">/ 1년</span>
                      </div>
                      <span className="text-sm font-bold text-red-500 bg-red-50 px-2 py-0.5 rounded-md">20% 특별 할인 적용</span>
                    </div>
                  ) : plan.id !== "FREE" && !isAnnual ? (
                    <div className="flex flex-col items-start mb-1 animate-in fade-in w-full">
                      <div className="h-[20px]"></div> {/* spacer to maintain height */}
                      <div className={`text-3xl font-extrabold ${plan.textColor} dark:text-white mt-1 mb-2`}>
                        {getAmount(plan.id, false).toLocaleString()}원
                        <span className="text-sm text-gray-500 font-normal ml-1">/ 월</span>
                      </div>
                      <span className="text-sm text-gray-400">매월 정기 결제</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-start mb-1 w-full">
                      <div className="h-[20px]"></div>
                      <div className={`text-3xl font-extrabold ${plan.textColor} dark:text-white mt-1 mb-2`}>
                        무료
                      </div>
                      <span className="text-sm text-gray-400">평생 0원</span>
                    </div>
                  )}
                </div>

                <button 
                  onClick={() => handleUpdatePlan(plan.id)}
                  disabled={plan.id === currentPlan}
                  className={`w-full py-3 px-4 rounded-xl font-bold transition-all border-2 flex items-center justify-center ${
                    plan.id === currentPlan 
                      ? "bg-gray-100 border-gray-200 text-gray-500 cursor-not-allowed dark:bg-neutral-800 dark:border-neutral-700 dark:text-gray-400" 
                      : plan.buttonColor
                  }`}
                >
                  {plan.id === currentPlan ? "현재 사용 중" : plan.buttonText}
                </button>

                <div className="mt-8 space-y-4 flex-1">
                  {plan.features.map((feature, idx) => {
                    const isMuted = feature.includes("없이") || feature.includes("불필요");
                    return (
                      <div key={idx} className={`flex items-start gap-3 text-sm ${isMuted ? 'text-gray-400 dark:text-gray-500' : 'text-gray-700 dark:text-gray-300'}`}>
                        <div className={`mt-0.5 rounded-full p-0.5 ${isMuted ? 'bg-gray-200 dark:bg-gray-700 text-white' : 'bg-blue-100 dark:bg-blue-900 text-blue-600 dark:text-blue-400'}`}>
                          <Check className="w-3 h-3" strokeWidth={3} />
                        </div>
                        <span className="leading-tight">{feature}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>

          <div className="mt-12 text-center text-gray-500 dark:text-gray-400 text-sm">
            <p>※ 결제 주기에 따라 언제든 취소 및 변경이 가능하며, 구독 만료일까지는 서비스가 유지됩니다.</p>
          </div>
        </>
      ) : (
        <div className="max-w-2xl mx-auto bg-white dark:bg-neutral-900 p-8 rounded-3xl border border-neutral-200 dark:border-neutral-800 shadow-xl mt-12 animate-in slide-in-from-bottom-4">
          <div className="flex justify-between items-center mb-8">
            <h2 className="text-2xl font-bold flex items-center gap-3 dark:text-white">
              <CreditCard className="text-blue-500" />
              결제 진행
            </h2>
            <button 
              onClick={() => {
                setIsCheckoutMode(false);
                setPaymentWidgets(null);
              }}
              className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
            >
              <X className="w-6 h-6 text-neutral-500" />
            </button>
          </div>

          <div className="bg-blue-50 dark:bg-blue-900/20 p-6 rounded-2xl mb-8 border border-blue-100 dark:border-blue-800/50">
            <h3 className="text-lg font-bold text-blue-900 dark:text-blue-100 mb-2">선택한 요금제</h3>
            <div className="flex justify-between items-end">
              <div>
                <div className="text-xl font-black text-blue-700 dark:text-blue-400">
                  {selectedPlan === 'PREMIUM' ? '프리미엄' : selectedPlan === 'PRO' ? '프로' : '베이직'} {isAnnual ? '연간' : '월간'} 구독
                </div>
                <div className="text-sm text-blue-600/80 dark:text-blue-300/80 mt-1 font-medium">
                  {isAnnual ? '12개월 20% 할인 적용됨' : '매월 1개월 단위 결제'}
                </div>
              </div>
              <div className="text-2xl font-bold text-blue-900 dark:text-blue-100">
                {getAmount(selectedPlan, isAnnual).toLocaleString()}원
              </div>
            </div>
          </div>

          <div className="space-y-6">
            <div id="payment-method" className="w-full min-h-[300px]"></div>
            <div id="agreement" className="w-full"></div>
            
            <button 
              onClick={handlePaymentRequest}
              disabled={isUpdatingPlan || !paymentWidgets}
              className="w-full py-4 bg-blue-600 hover:bg-blue-700 disabled:bg-neutral-300 disabled:cursor-not-allowed text-white font-bold rounded-2xl transition-colors shadow-lg shadow-blue-500/30 flex items-center justify-center gap-2 text-lg"
            >
              {isUpdatingPlan ? (
                <><Loader2 className="w-5 h-5 animate-spin" /> 결제 요청 중...</>
              ) : (
                `${getAmount(selectedPlan, isAnnual).toLocaleString()}원 결제하기`
              )}
            </button>
          </div>
        </div>
      )}
    </main>
  )
}
