"use client"
import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { db } from "@/lib/firebase"
import { doc, updateDoc, collection, query, where, onSnapshot, setDoc, serverTimestamp } from "firebase/firestore"
import { CreditCard, Check, Flame, Loader2, Info, X } from "lucide-react"
import { toast } from "sonner"
import { useRouter } from "next/navigation"


export default function BillingPage() {
  const { appUser } = useAuth()
  const [staffCount, setStaffCount] = useState(0)
  const [selectedPlan, setSelectedPlan] = useState<string>("PRO")
  const [isUpdatingPlan, setIsUpdatingPlan] = useState(false)
  const [isAnnual, setIsAnnual] = useState(true) // Toggle for Annual/Monthly
  const [isAgreed, setIsAgreed] = useState(false)
  
  // Scheduled Plan state
  const [scheduledPlan, setScheduledPlan] = useState<string | null>(null)
  
  const [isCheckoutMode, setIsCheckoutMode] = useState(false)
  const router = useRouter()
  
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
    const companyRef = doc(db, "Companies", appUser.company_code)
    const unsubscribeCompany = onSnapshot(companyRef, (docSnap) => {
      if (docSnap.exists() && docSnap.data().scheduledPlan) {
        setScheduledPlan(docSnap.data().scheduledPlan)
      } else {
        setScheduledPlan(null)
      }
    })

    const staffQuery = query(collection(db, "Users"), where("company_code", "==", appUser.company_code))
    const unsubscribeStaff = onSnapshot(staffQuery, (snapshot) => {
      setStaffCount(snapshot.docs.length)
    })
    return () => {
      unsubscribeCompany()
      unsubscribeStaff()
    }
  }, [appUser])

  const planTypeStr = String(appUser?.planType || '');
  const currentPlan = 
    planTypeStr.includes('15') || planTypeStr === 'COMPANY_UNLIMITED' ? 'PREMIUM' :
    planTypeStr.includes('10') ? 'PRO' :
    planTypeStr.includes('5') ? 'BASIC' : 'FREE';

  useEffect(() => {
    if (appUser?.planType) {
      setSelectedPlan(currentPlan)
    }
  }, [appUser?.planType])

  const handleUpdatePlan = async (planKey: string) => {
    if (!appUser?.company_code || !appUser?.uid) return
    
    if (planKey === "FREE") {
      toast.info("무료 요금제는 기본 제공됩니다. 다운그레이드를 원하시면 설정에서 구독 해지를 진행해주세요.");
      return;
    }

    const targetPlanNum = getPlanNumber(planKey);
    const currentPlanNum = getPlanNumber(currentPlan);

    // 1. 단계가 낮아지는 다운그레이드 예약
    if (targetPlanNum < currentPlanNum && currentPlan !== "FREE") {
      const planName = planKey === 'PREMIUM' ? '프리미엄' : planKey === 'PRO' ? '프로' : '베이직';
      const confirmed = window.confirm(`[다운그레이드 예약]\n다음 결제일부터 '${planName}' 요금제로 변경되도록 예약하시겠습니까?\n\n※ 다음 결제일 전까지는 현재 요금제의 혜택이 그대로 유지됩니다.`);
      
      if (confirmed) {
        try {
          const { updateDoc, doc } = await import("firebase/firestore");
          await updateDoc(doc(db, "Companies", appUser.company_code), {
            scheduledPlan: planKey
          });
          toast.success(`다음 결제일부터 ${planName} 요금제로 변경되도록 예약되었습니다.`);
        } catch (error) {
          console.error(error);
          toast.error("다운그레이드 예약 중 오류가 발생했습니다.");
        }
      }
      return;
    }

    // 2. 연간 -> 월간 변경 (크레딧 환산)
    if (appUser.billingCycle === 'YEARLY' && !isAnnual) {
      const confirmed = window.confirm(`[결제 주기 변경]\n연간 요금제에서 월간 요금제로 즉시 변경합니다.\n남은 연간 요금제 기간은 금액(크레딧)으로 환산되어 계정에 적립되며, 다음 달 결제부터 우선 차감됩니다.\n계속 진행하시겠습니까?`);
      
      if (confirmed) {
        setIsUpdatingPlan(true);
        try {
          const res = await fetch('/api/billing/change-plan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              company_code: appUser.company_code,
              uid: appUser.uid,
              newPlan: planKey,
              newCycle: 'MONTHLY'
            })
          });
          const data = await res.json();
          if (res.ok) {
            toast.success("결제 주기가 월간으로 변경되었으며 크레딧이 적립되었습니다.");
            router.push("/billing/success");
          } else {
            toast.error(data.error || "주기 변경 중 오류가 발생했습니다.");
          }
        } catch (e) {
          toast.error("서버 연결에 실패했습니다.");
        } finally {
          setIsUpdatingPlan(false);
        }
      }
      return;
    }

    setSelectedPlan(planKey)
    setIsCheckoutMode(true)
  }

  const handleCancelReservation = async () => {
    if (!appUser?.company_code) return;
    const confirmed = window.confirm("다운그레이드 예약을 취소하시겠습니까?\n취소 시 다음 결제일에 현재 요금제로 결제가 연장됩니다.");
    if (confirmed) {
      try {
        const { updateDoc, doc, deleteField } = await import("firebase/firestore");
        await updateDoc(doc(db, "Companies", appUser.company_code), {
          scheduledPlan: deleteField()
        });
        toast.success("다운그레이드 예약이 취소되었습니다.");
      } catch (error) {
        console.error(error);
        toast.error("예약 취소 중 오류가 발생했습니다.");
      }
    }
  }

  const handlePaymentRequest = async () => {
    if (!appUser || !appUser.company_code) return
    try {
      setIsUpdatingPlan(true)
      
      const planName = 
        selectedPlan === 'PREMIUM' ? '프리미엄' : 
        selectedPlan === 'PRO' ? '프로' : '베이직'

      const cycleName = isAnnual ? '(연간)' : '(월간)'
      const amount = getAmount(selectedPlan, isAnnual)
      const orderId = `order${Date.now()}${Math.random().toString(36).substring(2, 11)}`
      
      // 1. 선저장 로직: Firestore PendingPayments에 주문 정보 기록
      await setDoc(doc(db, "PendingPayments", orderId), {
        orderId,
        company_code: appUser.company_code,
        uid: appUser.uid,
        selectedPlan: getPlanNumber(selectedPlan),
        amount: amount,
        planType: selectedPlan,
        billingCycle: isAnnual ? 'YEARLY' : 'MONTHLY',
        status: "PENDING",
        createdAt: serverTimestamp()
      })

      // 2. 포트원 결제창 호출
      const storeId = process.env.NEXT_PUBLIC_PORTONE_STORE_ID || "";
      const channelKey = process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY || "";
      
      const PortOne = await import("@portone/browser-sdk/v2");
      const response = await PortOne.requestPayment({
        storeId,
        channelKey,
        paymentId: orderId,
        orderName: `코빌원 ${planName} ${cycleName} 구독`,
        totalAmount: amount,
        currency: "CURRENCY_KRW",
        payMethod: "CARD",
        customer: {
          fullName: appUser.user_name || "고객",
          phoneNumber: "010-0000-0000",
          email: appUser.email || "customer@example.com",
        }
      });

      if (response?.code !== undefined) {
        // 결제 실패 또는 취소
        toast.error(`결제 실패: ${response.message}`)
        setIsUpdatingPlan(false)
        setIsCheckoutMode(false)
        return
      }

      // 3. 결제 성공 시 백엔드 검증 API 호출
      const verifyRes = await fetch('/api/portone/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentId: response.paymentId })
      });

      let verifyData;
      try {
        verifyData = await verifyRes.json();
      } catch (e) {
        console.error("Failed to parse verification response", e);
        toast.error(`서버 응답 오류 (상태 코드: ${verifyRes.status})`);
        setIsCheckoutMode(false);
        setIsUpdatingPlan(false);
        return;
      }

      if (verifyRes.ok) {
        toast.success("결제 및 요금제 업그레이드가 완료되었습니다!");
        router.push("/billing/success");
      } else {
        toast.error(`결제 검증 실패: ${verifyData.error || '알 수 없는 오류'}`);
        setIsCheckoutMode(false);
      }

    } catch (error: any) {
      console.error(error)
      toast.error(`결제 요청 중 오류가 발생했습니다: ${error.message || '알 수 없는 오류'}`)
    } finally {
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
        "사용자 1명 (직원 추가 불가)",
        "기본 입출고 내역 제공",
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
      originalPrice: "연 300,000원",
      buttonText: "베이직 구매",
      features: [
        "창고(폴더) 최대 3개 생성",
        "사용자 최대 5명 초대 가능",
        "엑셀 일괄 업로드 지원",
        "거래처 관리 (기본 지원)",
        "대표님 전용 캘린더",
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
      originalPrice: "연 480,000원",
      buttonText: "프로 구매",
      features: [
        "창고(폴더) 최대 10개 생성",
        "사용자 최대 10명 초대 가능",
        "발주 시스템 지원",
        "사내톡 & 온라인 회의 (AI 요약 월 4회)",
        "거래처 관리 무제한 & 직원 상세 권한",
        "스마트 바코드/QR & 엑셀 완벽 지원",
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
      originalPrice: "연 960,000원",
      buttonText: "프리미엄 구매",
      features: [
        "창고(폴더) 최대 25개 생성",
        "사용자 최대 15명 초대 가능",
        "발주 시스템 지원",
        "사내톡 & 온라인 회의 (AI 요약 무제한)",
        "대표 전용 고급 통계 대시보드",
        "스마트 바코드/QR & 엑셀 완벽 지원",
        "직원 상세 권한 제어 및 최우선 지원"
      ],
      isPopular: false,
      color: "border-gray-200",
      buttonColor: "border-blue-500 text-blue-600 hover:bg-blue-50",
      textColor: "text-gray-900",
    }
  ];

  return (
    <main className="w-full max-w-7xl mx-auto p-4 md:p-8 space-y-8 pb-20">
      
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
            {(appUser?.credits ?? 0) > 0 && (
              <div className="mt-4 inline-flex items-center gap-2 bg-blue-50 dark:bg-blue-900/30 px-4 py-2 rounded-full text-blue-700 dark:text-blue-300">
                <span className="font-medium text-sm">보유 크레딧:</span>
                <span className="font-bold">{(appUser?.credits || 0).toLocaleString()}원</span>
              </div>
            )}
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
                      <span className="text-sm text-gray-400 line-through">연 {(getAmount(plan.id, false) * 12).toLocaleString()}원</span>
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
                  onClick={() => {
                    if (plan.id === scheduledPlan) {
                      handleCancelReservation();
                    } else {
                      handleUpdatePlan(plan.id);
                    }
                  }}
                  disabled={plan.id === currentPlan && (appUser?.billingCycle === 'YEARLY') === isAnnual}
                  className={`w-full py-3 px-4 rounded-xl font-bold transition-all border-2 flex items-center justify-center ${
                    plan.id === currentPlan && (appUser?.billingCycle === 'YEARLY') === isAnnual
                      ? "bg-gray-100 border-gray-200 text-gray-500 cursor-not-allowed dark:bg-neutral-800 dark:border-neutral-700 dark:text-gray-400" 
                      : plan.id === scheduledPlan
                      ? "bg-green-100 border-green-200 text-green-700 hover:bg-green-200 cursor-pointer dark:bg-green-900/30 dark:border-green-800 dark:text-green-400 dark:hover:bg-green-900/50"
                      : getPlanNumber(plan.id) < getPlanNumber(currentPlan) && currentPlan !== "FREE"
                      ? "bg-white border-neutral-300 text-neutral-600 hover:bg-neutral-50 dark:bg-neutral-900 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800"
                      : plan.id === currentPlan
                      ? "bg-blue-600 border-blue-600 text-white hover:bg-blue-700 cursor-pointer shadow-lg"
                      : plan.buttonColor
                  }`}
                >
                  {plan.id === currentPlan && (appUser?.billingCycle === 'YEARLY') === isAnnual ? "현재 사용 중" : 
                   plan.id === currentPlan && !isAnnual ? "월간 결제로 변경 (크레딧 적립)" :
                   plan.id === currentPlan && isAnnual ? "연간 결제로 변경" :
                   plan.id === scheduledPlan ? "예약됨 (클릭하여 취소)" :
                   (getPlanNumber(plan.id) < getPlanNumber(currentPlan) && currentPlan !== "FREE") ? "다운그레이드 예약" : 
                   plan.buttonText}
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
              }}
              className="p-2 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-full transition-colors"
            >
              <X className="w-6 h-6 text-neutral-500" />
            </button>
          </div>

          <div className="bg-blue-50 dark:bg-blue-900/20 p-6 rounded-2xl mb-6 border border-blue-100 dark:border-blue-800/50">
            <h3 className="text-lg font-bold text-blue-900 dark:text-blue-100 mb-4">선택한 요금제</h3>
            
            <div className="flex justify-between items-center mb-4">
              <div>
                <div className="text-lg font-bold text-blue-800 dark:text-blue-300">
                  {selectedPlan === 'PREMIUM' ? '프리미엄' : selectedPlan === 'PRO' ? '프로' : '베이직'} {isAnnual ? '연간' : '월간'} 구독
                </div>
                <div className="text-sm text-blue-600/80 dark:text-blue-400/80 mt-0.5">
                  {isAnnual ? '매년 1년 단위 정기 결제 (20% 할인)' : '매월 1개월 단위 정기 결제'}
                </div>
              </div>
              <div className="text-2xl font-black text-blue-900 dark:text-blue-100">
                {getAmount(selectedPlan, isAnnual).toLocaleString()}원
              </div>
            </div>

            <div className="border-t border-blue-200/50 dark:border-blue-800/30 pt-4 mt-2 space-y-2">
              <div className="flex justify-between text-sm text-blue-700/80 dark:text-blue-300/80">
                <span>공급가액</span>
                <span>{Math.round(getAmount(selectedPlan, isAnnual) / 1.1).toLocaleString()}원</span>
              </div>
              <div className="flex justify-between text-sm text-blue-700/80 dark:text-blue-300/80">
                <span>부가세 (10%)</span>
                <span>{(getAmount(selectedPlan, isAnnual) - Math.round(getAmount(selectedPlan, isAnnual) / 1.1)).toLocaleString()}원</span>
              </div>
              {(appUser?.credits ?? 0) > 0 && (
                <div className="flex justify-between text-sm font-bold text-red-600 dark:text-red-400 pt-2 border-t border-blue-200/50 dark:border-blue-800/30">
                  <span>보유 크레딧 할인</span>
                  <span>-{(appUser?.credits || 0).toLocaleString()}원</span>
                </div>
              )}
            </div>
          </div>

          <div className="bg-neutral-50 dark:bg-neutral-800/50 p-5 rounded-xl mb-8 space-y-3 border border-neutral-200 dark:border-neutral-700">
            <div className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300 font-medium">
              <span className="w-2 h-2 rounded-full bg-blue-500"></span>
              다음 결제일: {
                (() => {
                  const d = new Date();
                  if (isAnnual) d.setFullYear(d.getFullYear() + 1);
                  else d.setMonth(d.getMonth() + 1);
                  return `${d.getFullYear()}년 ${String(d.getMonth() + 1).padStart(2, '0')}월 ${String(d.getDate()).padStart(2, '0')}일`;
                })()
              }
            </div>
            
            <label className="flex items-start gap-3 cursor-pointer group mt-4 pt-4 border-t border-neutral-200 dark:border-neutral-700">
              <div className="relative flex items-center justify-center mt-0.5">
                <input 
                  type="checkbox" 
                  checked={isAgreed}
                  onChange={(e) => setIsAgreed(e.target.checked)}
                  className="w-5 h-5 rounded border-neutral-300 text-blue-600 focus:ring-blue-500 dark:border-neutral-600 dark:bg-neutral-700 transition-colors cursor-pointer"
                />
              </div>
              <div className="flex-1 text-sm text-neutral-600 dark:text-neutral-400 group-hover:text-neutral-900 dark:group-hover:text-neutral-200 transition-colors">
                서비스 이용 약관 및 정기결제 자동 갱신 규정에 동의합니다. (결제는 언제든 설정에서 해지할 수 있습니다.)
              </div>
            </label>
          </div>

          <div className="space-y-6">
            <button 
              onClick={handlePaymentRequest}
              disabled={isUpdatingPlan || !isAgreed}
              className={`w-full py-4 font-bold rounded-2xl transition-all flex items-center justify-center gap-2 text-lg shadow-lg ${
                !isAgreed 
                  ? 'bg-neutral-200 text-neutral-400 cursor-not-allowed dark:bg-neutral-800 dark:text-neutral-500 shadow-none' 
                  : isUpdatingPlan 
                    ? 'bg-blue-500 text-white cursor-wait opacity-90' 
                    : 'bg-blue-600 hover:bg-blue-700 text-white shadow-blue-500/30'
              }`}
            >
              {isUpdatingPlan ? (
                <><Loader2 className="w-6 h-6 animate-spin" /> 결제 진행 중...</>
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
