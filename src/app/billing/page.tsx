"use client"
import { useState, useEffect } from "react"
import { useAuth } from "@/contexts/AuthContext"
import { auth, db } from "@/lib/firebase"
import { doc, updateDoc, collection, query, where, onSnapshot, setDoc, serverTimestamp } from "firebase/firestore"
import { CreditCard, Check, Flame, Loader2, Info, X } from "lucide-react"
import { toast } from "sonner"
import { useRouter } from "next/navigation"


export default function BillingPage() {
  const { currentUser, appUser } = useAuth()
  const [staffCount, setStaffCount] = useState(0)
  const [selectedPlan, setSelectedPlan] = useState<string>("PRO")
  const [isUpdatingPlan, setIsUpdatingPlan] = useState(false)
  const [isAgreed, setIsAgreed] = useState(false)
  
  // Scheduled Plan state
  const [scheduledPlan, setScheduledPlan] = useState<string | null>(null)
  const [autoRenew, setAutoRenew] = useState<boolean>(false)
  
  const [pricingConfig, setPricingConfig] = useState({
    monthlyBasic: 25000,
    monthlyPro: 40000,
    monthlyPremium: 80000,
    salePercentage: 0
  });

  const [isCheckoutMode, setIsCheckoutMode] = useState(false)
  
  // One-Click Upgrade states
  const [showUpgradeModal, setShowUpgradeModal] = useState(false)
  const [upgradeTargetPlan, setUpgradeTargetPlan] = useState<string>("")
  const [upgradeData, setUpgradeData] = useState<any>(null)
  const [isCalculatingUpgrade, setIsCalculatingUpgrade] = useState(false)
  const [isProcessingUpgrade, setIsProcessingUpgrade] = useState(false)
  
  const router = useRouter()

  useEffect(() => {
    if (appUser && appUser.role !== 'master') {
      toast.error("결제 권한이 없습니다.");
      router.replace('/dashboard');
    }
  }, [appUser, router]);

  if (appUser && appUser.role !== 'master') {
    return null; // Prevent rendering while redirecting
  }
  
  const getAmount = (plan: string, applyDiscount: boolean = true) => {
    let baseMonthly = 0;
    if (plan === "BASIC") baseMonthly = pricingConfig.monthlyBasic;
    if (plan === "PRO") baseMonthly = pricingConfig.monthlyPro;
    if (plan === "PREMIUM") baseMonthly = pricingConfig.monthlyPremium;

    if (applyDiscount && pricingConfig.salePercentage > 0) {
      return baseMonthly * (1 - pricingConfig.salePercentage / 100);
    }
    return baseMonthly;
  }

  const getPlanNumber = (plan: string) => {
    if (plan === "BASIC") return 5
    if (plan === "PRO") return 10
    if (plan === "PREMIUM") return 15
    return 1
  }

  useEffect(() => {
    if (!db) return;
    
    const pricingRef = doc(db, 'SystemConfig', 'Pricing');
    const unsubscribePricing = onSnapshot(pricingRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setPricingConfig({
          monthlyBasic: data.monthlyBasic ?? 25000,
          monthlyPro: data.monthlyPro ?? 40000,
          monthlyPremium: data.monthlyPremium ?? 80000,
          salePercentage: data.salePercentage ?? 0
        });
      }
    });

    if (!appUser?.company_code) {
      return () => unsubscribePricing();
    }

    const companyRef = doc(db, "Companies", appUser.company_code)
    const unsubscribeCompany = onSnapshot(companyRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        if (data.scheduledPlan) {
          setScheduledPlan(data.scheduledPlan)
        } else {
          setScheduledPlan(null)
        }
        setAutoRenew(data.auto_renew === true)
      } else {
        setScheduledPlan(null)
        setAutoRenew(false)
      }
    })

    const staffQuery = query(collection(db, "Users"), where("company_code", "==", appUser.company_code))
    const unsubscribeStaff = onSnapshot(staffQuery, (snapshot) => {
      setStaffCount(snapshot.docs.length)
    })
    return () => {
      unsubscribeCompany()
      unsubscribeStaff()
      unsubscribePricing()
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

    if (currentPlan !== "FREE" && autoRenew) {
      // 구독 중인 고객의 업그레이드 로직 (일할 계산 적용된 원클릭 결제)
      setIsCalculatingUpgrade(true);
      setUpgradeTargetPlan(planKey);
      
      try {
        const idToken = await currentUser?.getIdToken();
        const res = await fetch('/api/portone/upgrade/calculate', {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${idToken}`
          },
          body: JSON.stringify({ 
            company_code: appUser.company_code,
            uid: appUser.uid,
            targetPlanType: planKey
          })
        });
        const data = await res.json();
        if (res.ok) {
          setUpgradeData(data);
          setShowUpgradeModal(true);
        } else {
          toast.error(`업그레이드 정보 불러오기 실패: ${data.error}`);
        }
      } catch (error) {
        console.error(error);
        toast.error("계산 중 오류가 발생했습니다.");
      } finally {
        setIsCalculatingUpgrade(false);
      }
      return;
    }

    setSelectedPlan(planKey)
    setIsCheckoutMode(true)
  }

  const handleConfirmUpgrade = async () => {
    if (!appUser?.company_code || !upgradeData) return;
    setIsProcessingUpgrade(true);
    try {
      const idToken = await currentUser?.getIdToken();
      const res = await fetch('/api/portone/upgrade', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ 
          company_code: appUser.company_code,
          uid: appUser.uid,
          targetPlanType: upgradeTargetPlan,
          finalAmount: upgradeData.finalAmount
        })
      });
      const data = await res.json();
      if (res.ok) {
        toast.success("요금제가 성공적으로 업그레이드되었습니다!");
        setShowUpgradeModal(false);
        router.push("/billing/success");
      } else {
        toast.error(`업그레이드 실패: ${data.error}`);
      }
    } catch (error) {
      console.error(error);
      toast.error("결제 처리 중 오류가 발생했습니다.");
    } finally {
      setIsProcessingUpgrade(false);
    }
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

  const handleCancelSubscription = async () => {
    if (!appUser?.company_code) return;
    const confirmed = window.confirm("정말 정기구독을 해지하시겠습니까?\n해지하더라도 이번 결제 주기(만료일)까지는 요금제가 유지되며, 다음 달부터 결제가 진행되지 않습니다.");
    
    if (confirmed) {
      try {
        const idToken = await currentUser?.getIdToken();
        const res = await fetch('/api/portone/cancel', {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${idToken}`
          },
          body: JSON.stringify({ 
            company_code: appUser.company_code,
            uid: appUser.uid
          })
        });
        const data = await res.json();
        if (res.ok) {
          toast.success("구독 해지가 정상적으로 완료되었습니다.");
          setAutoRenew(false);
        } else {
          toast.error(`해지 실패: ${data.error}`);
        }
      } catch (error) {
        console.error("Cancel Subscription Error:", error);
        toast.error("구독 해지 중 오류가 발생했습니다.");
      }
    }
  }

  const handleResumeSubscription = async () => {
    if (!appUser?.company_code) return;
    const confirmed = window.confirm("해지했던 구독을 다시 살려내시겠습니까?\n기존에 등록된 카드로 만료일에 맞춰 결제가 다시 예약됩니다.");
    
    if (confirmed) {
      try {
        const idToken = await currentUser?.getIdToken();
        const res = await fetch('/api/portone/resume', {
          method: 'POST',
          headers: { 
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${idToken}`
          },
          body: JSON.stringify({ 
            company_code: appUser.company_code,
            uid: appUser.uid
          })
        });
        const data = await res.json();
        if (res.ok) {
          toast.success("구독 해지가 철회되고 정상적으로 재구독 처리되었습니다!");
          setAutoRenew(true);
        } else {
          toast.error(`재구독 실패: ${data.error}`);
        }
      } catch (error) {
        console.error("Resume Subscription Error:", error);
        toast.error("재구독 처리 중 오류가 발생했습니다.");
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

      const amount = getAmount(selectedPlan)
      const orderId = `order${Date.now()}${Math.random().toString(36).substring(2, 11)}`
      
      // 1. 선저장 로직: Firestore PendingPayments에 주문 정보 기록
      await setDoc(doc(db, "PendingPayments", orderId), {
        orderId,
        company_code: appUser.company_code,
        uid: appUser.uid,
        selectedPlan: getPlanNumber(selectedPlan),
        amount: amount,
        planType: selectedPlan,
        billingCycle: 'MONTHLY',
        status: "PENDING",
        createdAt: serverTimestamp()
      })

      // 2. 포트원 결제창 호출
      const storeId = process.env.NEXT_PUBLIC_PORTONE_STORE_ID || "";
      const channelKey = process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY || "";
      
      const PortOne = await import("@portone/browser-sdk/v2");
      const response = await PortOne.requestIssueBillingKey({
        storeId,
        channelKey,
        billingKeyMethod: "CARD",
        issueId: orderId,
        issueName: `코빌원 ${planName} (월간) 정기결제 빌링키`,
        customer: {
          customerId: appUser.uid,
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

      // 3. 빌링키 발급 성공 시 백엔드 구독 결제 API 호출
      const idToken = await currentUser?.getIdToken();
      const verifyRes = await fetch('/api/portone/subscribe', {
        method: 'POST',
        headers: { 
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${idToken}`
        },
        body: JSON.stringify({ 
          billingKey: response.billingKey,
          issueId: response.issueId,
          orderId,
          amount
        })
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
        { text: "창고(폴더) 1개 생성 제한", help: "단일 공간에서만 재고 관리가 가능합니다." },
        { text: "사용자 1명 (직원 추가 불가)", help: "추가 직원을 초대할 수 없는 1인 전용 요금제입니다." },
        { text: "기본 입출고 내역 제공", help: "재고의 입고 및 출고 내역을 기본적으로 기록하고 조회할 수 있습니다." },
        { text: "데이터 암호화 백업", help: "모든 재고 데이터는 안전하게 암호화되어 클라우드에 백업됩니다." },
        { text: "내 캘린더 전용 (통합 제외)", help: "개인 일정만 볼 수 있습니다. 회사 통합 캘린더 탭은 베이직 플랜 이상부터 지원합니다." },
        { text: "기본 이메일 기술 지원", help: "시스템 사용 중 발생하는 문제에 대해 이메일로 기술 지원을 받을 수 있습니다." }
      ],
      isPopular: false,
      color: "border-gray-200 dark:border-neutral-800",
      buttonColor: "border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-neutral-700 dark:text-neutral-300 dark:hover:bg-neutral-800",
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
        { text: "창고(폴더) 최대 3개 생성", help: "재고를 3개의 독립된 공간(창고/폴더)으로 분리하여 관리할 수 있습니다." },
        { text: "사용자 최대 5명 초대 가능", help: "직원을 5명까지 초대하여 함께 재고를 관리할 수 있습니다." },
        { text: "엑셀 일괄 업로드 지원", help: "기존에 엑셀로 관리하던 재고 데이터를 클릭 한 번에 시스템으로 불러옵니다." },
        { text: "거래처 관리 (기본 지원)", help: "상품을 공급하거나 납품받는 거래처 정보를 등록하고 관리할 수 있습니다." },
        { text: "회사 통합 캘린더 지원", help: "직원들이 등록한 모든 주요 입출고 및 발주 일정을 한눈에 파악할 수 있는 회사 통합 캘린더 탭을 제공합니다." },
        { text: "일반 기술 지원 (이메일)", help: "시스템 사용 중 발생하는 문제에 대해 이메일로 일반 기술 지원을 받을 수 있습니다." }
      ],
      isPopular: false,
      color: "border-gray-200 dark:border-neutral-800",
      buttonColor: "border-blue-500 text-blue-600 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-900/20",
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
        { text: "창고(폴더) 최대 10개 생성", help: "재고를 10개의 독립된 공간(창고/폴더)으로 분리하여 체계적으로 관리할 수 있습니다." },
        { text: "사용자 최대 10명 초대 가능", help: "직원을 10명까지 초대하여 여러 명이 함께 재고를 관리할 수 있습니다." },
        { text: "발주 시스템 지원", help: "재고가 부족할 때 공급처(거래처)로 바로 보낼 수 있는 발주서를 시스템 내에서 생성 및 관리합니다." },
        { text: "사내톡 & 온라인 회의 (AI 요약 월 4회)", help: "화상 회의 내용을 AI가 자동으로 요약하고 주요 결정 사항을 정리해 줍니다." },
        { text: "회사 통합 캘린더 지원", help: "직원들이 등록한 모든 주요 입출고 및 발주 일정을 한눈에 파악할 수 있는 회사 통합 캘린더 탭을 제공합니다." },
        { text: "거래처 관리 무제한 & 직원 상세 권한", help: "무제한으로 거래처를 등록하고, 각 직원별로 접근할 수 있는 메뉴와 권한을 상세하게 설정할 수 있습니다." },
        { text: "스마트 바코드/QR & 엑셀 완벽 지원", help: "스마트폰 카메라로 바코드를 스캔하여 입출고를 손쉽게 처리할 수 있습니다." },
        { text: "지점 간 다이렉트 재고 이동", help: "창고(지점) 간 재고 수량을 클릭 한 번으로 즉시 전송할 수 있습니다." },
        { text: "우선 기술 지원 (채팅/이메일)", help: "채팅과 이메일을 통해 더 빠르고 우선적인 기술 지원을 받을 수 있습니다." }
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
        { text: "창고(폴더) 최대 25개 생성", help: "재고를 25개의 독립된 공간(창고/폴더)으로 분리하여 기업 규모에 맞게 관리할 수 있습니다." },
        { text: "사용자 최대 15명 초대 가능", help: "직원을 15명까지 초대하여 대규모 팀 단위로 재고를 관리할 수 있습니다." },
        { text: "AI 스마트 수요 예측 및 자동 발주", help: "과거 재고 소진 데이터를 분석하여 언제 품절될지 예측하고, 적정 수량의 발주 초안을 AI가 자동으로 추천해 줍니다." },
        { text: "사내톡 & 온라인 회의 (AI 요약 무제한)", help: "무제한 회의 요약과 사내 메신저를 통해 강력한 협업 환경을 구축합니다." },
        { text: "회사 통합 캘린더 지원", help: "직원들이 등록한 모든 주요 입출고 및 발주 일정을 한눈에 파악할 수 있는 회사 통합 캘린더 탭을 제공합니다." },
        { text: "다중 지점 간 배송중(In-Transit) 추적", help: "본사에서 지점으로 재고 이동 시 '배송 중' 상태를 지원하여, 도착 지점에서 입고 승인 전까지 재고 분실을 완벽 방지합니다." },
        { text: "대표 전용 고급 통계 대시보드", help: "입출고 트렌드, 부서별 재고 현황 등 심도 있는 분석 데이터를 시각적인 대시보드로 제공합니다." },
        { text: "스마트 바코드/QR & 엑셀 완벽 지원", help: "스마트폰 카메라로 바코드를 스캔하여 입출고를 처리하고 엑셀 파일과 완벽하게 호환됩니다." },
        { text: "직원 상세 권한 제어 및 최우선 지원", help: "직원별로 정밀한 접근 권한을 설정할 수 있으며, 365일 최우선 전담 기술 지원을 제공합니다." }
      ],
      isPopular: false,
      color: "border-gray-200 dark:border-neutral-800",
      buttonColor: "border-blue-500 text-blue-600 hover:bg-blue-50 dark:border-blue-400 dark:text-blue-400 dark:hover:bg-blue-900/20",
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
                  {plan.id !== "FREE" ? (
                    <div className="flex flex-col items-start mb-1 animate-in fade-in w-full">
                      {pricingConfig.salePercentage > 0 ? (
                        <>
                          <span className="text-sm text-gray-400 line-through">월 {getAmount(plan.id, false).toLocaleString()}원</span>
                          <div className={`text-3xl font-extrabold ${plan.textColor} dark:text-white mt-1 mb-2`}>
                            {getAmount(plan.id).toLocaleString()}원
                            <span className="text-sm text-gray-500 font-normal ml-1">/ 월</span>
                          </div>
                          <span className="text-sm font-bold text-red-500 bg-red-50 px-2 py-0.5 rounded-md">{pricingConfig.salePercentage}% 특별 할인 적용</span>
                        </>
                      ) : (
                        <>
                          <div className="h-[20px]"></div> {/* spacer to maintain height */}
                          <div className={`text-3xl font-extrabold ${plan.textColor} dark:text-white mt-1 mb-2`}>
                            {getAmount(plan.id).toLocaleString()}원
                            <span className="text-sm text-gray-500 font-normal ml-1">/ 월</span>
                          </div>
                          <span className="text-sm text-gray-400">매월 정기 결제</span>
                        </>
                      )}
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
                    if (plan.id === currentPlan) {
                      if (plan.id !== 'FREE') {
                        if (autoRenew) {
                          handleCancelSubscription();
                        } else {
                          handleResumeSubscription();
                        }
                      }
                      return; 
                    }
                    if (plan.id === scheduledPlan) {
                      handleCancelReservation();
                    } else {
                      handleUpdatePlan(plan.id);
                    }
                  }}
                  disabled={plan.id === currentPlan && (plan.id === 'FREE')}
                  className={`w-full py-3 px-4 rounded-xl font-bold transition-all border-2 flex items-center justify-center ${
                    plan.id === currentPlan && (plan.id === 'FREE')
                      ? "bg-gray-100 border-gray-200 text-gray-500 cursor-not-allowed dark:bg-neutral-800 dark:border-neutral-700 dark:text-gray-400" 
                      : plan.id === currentPlan && autoRenew
                      ? "bg-red-50 border-red-200 text-red-600 hover:bg-red-100 cursor-pointer dark:bg-red-900/30 dark:border-red-800 dark:text-red-400 dark:hover:bg-red-900/50"
                      : plan.id === currentPlan && !autoRenew
                      ? "bg-green-50 border-green-500 text-green-700 hover:bg-green-100 cursor-pointer dark:bg-green-900/30 dark:border-green-400 dark:text-green-400 dark:hover:bg-green-900/50 shadow-md"
                      : plan.id === scheduledPlan
                      ? "bg-green-100 border-green-200 text-green-700 hover:bg-green-200 cursor-pointer dark:bg-green-900/30 dark:border-green-800 dark:text-green-400 dark:hover:bg-green-900/50"
                      : getPlanNumber(plan.id) < getPlanNumber(currentPlan) && currentPlan !== "FREE"
                      ? "bg-white border-neutral-300 text-neutral-600 hover:bg-neutral-50 dark:bg-neutral-900 dark:border-neutral-700 dark:text-neutral-400 dark:hover:bg-neutral-800 cursor-pointer"
                      : plan.buttonColor + " cursor-pointer"
                  }`}
                >
                  {plan.id === currentPlan 
                    ? (plan.id === 'FREE' ? "현재 사용 중" : autoRenew ? "구독 해지" : "구독 해지 철회 (재구독)")
                    : plan.id === scheduledPlan ? "예약됨 (클릭하여 취소)" 
                    : (getPlanNumber(plan.id) < getPlanNumber(currentPlan) && currentPlan !== "FREE") ? "다운그레이드 예약" 
                    : (currentPlan !== "FREE" && autoRenew) 
                      ? (isCalculatingUpgrade && upgradeTargetPlan === plan.id ? "계산 중..." : "즉시 업그레이드") 
                      : plan.buttonText}
                </button>

                <div className="mt-8 space-y-4 flex-1">
                  {plan.features.map((feature, idx) => {
                    const isMuted = feature.text.includes("없이") || feature.text.includes("불필요");
                    return (
                      <div key={idx} className={`flex items-start gap-3 text-sm ${isMuted ? 'text-gray-400 dark:text-gray-500' : 'text-gray-700 dark:text-gray-300'}`}>
                        <div className={`mt-0.5 rounded-full p-0.5 ${isMuted ? 'bg-gray-200 dark:bg-gray-700 text-white' : 'bg-blue-100 dark:bg-blue-900 text-blue-600 dark:text-blue-400'}`}>
                          <Check className="w-3 h-3" strokeWidth={3} />
                        </div>
                        <div className="flex-1 flex items-center gap-1.5 group relative">
                          <span className="leading-tight">{feature.text}</span>
                          {feature.help && (
                            <div className="relative flex items-center justify-center">
                              <Info className="w-4 h-4 text-gray-400 hover:text-blue-500 cursor-help transition-colors" />
                              <div className="absolute left-1/2 -translate-x-1/2 bottom-full mb-2 hidden group-hover:block w-[240px] p-3 bg-gray-900 dark:bg-neutral-800 text-white dark:text-gray-200 text-xs rounded-xl shadow-xl z-50 whitespace-normal text-left leading-relaxed">
                                {feature.help}
                                <div className="absolute top-full left-1/2 -translate-x-1/2 border-4 border-transparent border-t-gray-900 dark:border-t-neutral-800"></div>
                              </div>
                            </div>
                          )}
                        </div>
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
                  {selectedPlan === 'PREMIUM' ? '프리미엄' : selectedPlan === 'PRO' ? '프로' : '베이직'} 월간 구독
                </div>
                <div className="text-sm text-blue-600/80 dark:text-blue-400/80 mt-0.5">
                  '매월 1개월 단위 정기 결제'
                </div>
              </div>
              <div className="text-2xl font-black text-blue-900 dark:text-blue-100">
                {getAmount(selectedPlan).toLocaleString()}원
              </div>
            </div>

            <div className="border-t border-blue-200/50 dark:border-blue-800/30 pt-4 mt-2 space-y-2">
              <div className="flex justify-between text-sm text-blue-700/80 dark:text-blue-300/80">
                <span>공급가액</span>
                <span>{Math.round(getAmount(selectedPlan) / 1.1).toLocaleString()}원</span>
              </div>
              <div className="flex justify-between text-sm text-blue-700/80 dark:text-blue-300/80">
                <span>부가세 (10%)</span>
                <span>{(getAmount(selectedPlan) - Math.round(getAmount(selectedPlan) / 1.1)).toLocaleString()}원</span>
              </div>
            </div>
          </div>

          <div className="bg-neutral-50 dark:bg-neutral-800/50 p-5 rounded-xl mb-8 space-y-3 border border-neutral-200 dark:border-neutral-700">
            <div className="flex items-center gap-2 text-sm text-neutral-700 dark:text-neutral-300 font-medium">
              <span className="w-2 h-2 rounded-full bg-blue-500"></span>
              다음 결제일: {
                (() => {
                  const d = new Date();
                  d.setMonth(d.getMonth() + 1);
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
                `${getAmount(selectedPlan).toLocaleString()}원 결제하기`
              )}
            </button>
          </div>
        </div>
      )}

      {/* Upgrade Modal */}
      {showUpgradeModal && upgradeData && (
        <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-3xl p-6 md:p-8 max-w-md w-full shadow-2xl animate-in zoom-in-95">
            <h3 className="text-2xl font-bold mb-4 dark:text-white">🚀 요금제 즉시 업그레이드</h3>
            
            <div className="space-y-4 mb-6">
              <p className="text-gray-600 dark:text-gray-400">
                고객님의 소중한 요금이 낭비되지 않도록, <br/>
                기존 요금제의 <strong>남은 기간만큼을 일할 계산하여</strong> <br/>자동 할인해 드립니다!
              </p>
              
              <div className="bg-blue-50 dark:bg-blue-900/20 rounded-2xl p-5 border border-blue-100 dark:border-blue-800/50">
                <div className="flex justify-between items-center mb-3">
                  <span className="text-gray-500 dark:text-gray-400">새 요금제 ({upgradeData.targetPlanType}) 월액</span>
                  <span className="font-medium text-gray-900 dark:text-gray-200">{upgradeData.targetPrice.toLocaleString()}원</span>
                </div>
                <div className="flex justify-between items-center mb-3">
                  <span className="text-blue-600 dark:text-blue-400">기존 요금제 잔여 가치 할인</span>
                  <span className="font-bold text-blue-600 dark:text-blue-400">- {upgradeData.creditAmount.toLocaleString()}원</span>
                </div>
                <div className="border-t border-blue-200/50 dark:border-blue-800/30 pt-3 flex justify-between items-center">
                  <span className="font-bold text-gray-900 dark:text-white text-lg">오늘 최종 결제 금액</span>
                  <span className="font-black text-2xl text-blue-600 dark:text-blue-400">{upgradeData.finalAmount.toLocaleString()}원</span>
                </div>
              </div>
              
              <p className="text-sm text-gray-500 dark:text-gray-400 text-center">
                ※ 결제가 완료되면 결제 주기가 <strong className="text-gray-700 dark:text-gray-300">오늘부터 1개월 뒤</strong>로 새로 리셋되며, 기존에 등록된 카드로 즉시 자동 결제됩니다.
              </p>
            </div>

            <div className="flex gap-3">
              <button 
                onClick={() => setShowUpgradeModal(false)}
                disabled={isProcessingUpgrade}
                className="flex-1 py-3 rounded-xl bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-neutral-800 dark:text-gray-300 dark:hover:bg-neutral-700 font-bold transition-colors disabled:opacity-50"
              >
                취소
              </button>
              <button 
                onClick={handleConfirmUpgrade}
                disabled={isProcessingUpgrade}
                className="flex-1 py-3 rounded-xl bg-blue-600 text-white hover:bg-blue-700 font-bold transition-colors disabled:opacity-50 flex justify-center items-center gap-2"
              >
                {isProcessingUpgrade ? <><Loader2 className="w-5 h-5 animate-spin" /> 진행 중...</> : '지금 즉시 결제하기'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
