"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Check, CreditCard, Box, Calculator, Users, FileText, CheckCircle2, Truck } from "lucide-react";
import { db, auth } from "@/lib/firebase";
import { doc, onSnapshot } from "firebase/firestore";
import { useLanguage } from "@/contexts/LanguageContext";
import { useFeatureFlags } from "@/contexts/FeatureFlagContext";

declare global {
  interface Window {
    IMP?: any;
  }
}

const MODULES = [
  { id: 'core', nameKey: 'mod.core', name: '기본 플랫폼 (필수)', price: 10000, required: true, icon: <Box className="w-5 h-5" />, descKey: 'mod.core.desc', desc: '창고, 재고 입출고, 사내 캘린더, 사내톡' },
  { id: 'scm', nameKey: 'mod.scm', name: '스마트 SCM & 물류', price: 20000, required: false, icon: <Truck className="w-5 h-5" />, descKey: 'mod.scm.desc', desc: 'B2B 숏츠형 물류 뷰어, 수불 관리, 타임라인' },
  { id: 'production', nameKey: 'mod.production', name: 'MES 생산 & 다단계 BOM', price: 25000, required: false, icon: <Box className="w-5 h-5" />, descKey: 'mod.production.desc', desc: 'BOM 등록, 백플러시 자동 역산' },
  { id: 'sales', nameKey: 'mod.sales', name: '영업 & 구매 사이클', price: 20000, required: false, icon: <CreditCard className="w-5 h-5" />, descKey: 'mod.sales.desc', desc: '견적-주문-출하 연계, 단가표, 포털' },
  { id: 'finance', nameKey: 'mod.finance', name: '스마트 회계 & 세무', price: 30000, required: false, icon: <Calculator className="w-5 h-5" />, descKey: 'mod.finance.desc', desc: '자동 전표, 통장 스크래핑, 세금계산서' },
  { id: 'hr', nameKey: 'mod.hr', name: '인사 & 급여', price: 20000, required: false, icon: <Users className="w-5 h-5" />, descKey: 'mod.hr.desc', desc: '스마트 근태, 각종 수당 계산, 급여 명세서' },
  { id: 'approval', nameKey: 'mod.approval', name: '전자결재 & 통제', price: 15000, required: false, icon: <FileText className="w-5 h-5" />, descKey: 'mod.approval.desc', desc: '결재 문서 빌더, 전표 자동 반영' }
];


export default function BillingSettingsPage() {
  const { t, formatCurrency } = useLanguage();
  const { isAutoScrapingReady } = useFeatureFlags();
  const { appUser } = useAuth();
  const [modules, setModules] = useState<any[]>(MODULES);
  const [aiPricingConfig, setAiPricingConfig] = useState({ pricePerToken: 1.5, discountToken1k: 10, discountToken3k: 20, discountToken5k: 30 });
  const [selectedModules, setSelectedModules] = useState<Record<string, boolean>>({
    core: true,
  });
  const [aiTokenAmount, setAiTokenAmount] = useState<number>(100);
  const [isChargingTokens, setIsChargingTokens] = useState(false);
  const [agreePenalty, setAgreePenalty] = useState(false);
  const serviceCredits = appUser?.serviceCredits ?? (appUser as any)?.companyCredits ?? 0;

  let trialDaysLeft = 14;
  if (appUser?.subscription_end_date) {
    const expireDate = appUser.subscription_end_date.toDate ? appUser.subscription_end_date.toDate() : new Date(appUser.subscription_end_date.seconds ? appUser.subscription_end_date.seconds * 1000 : appUser.subscription_end_date);
    const now = new Date();
    const diffTime = expireDate.getTime() - now.getTime();
    trialDaysLeft = Math.max(0, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));
  }

  useEffect(() => {
    const unsubscribe = onSnapshot(doc(db, "SystemConfig", "Pricing"), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setModules(MODULES.map(mod => {
          let updatedDesc = mod.desc;
          if (mod.id === 'finance') {
            updatedDesc = isAutoScrapingReady ? '자동 전표, 통장 스크래핑, 세금계산서' : '수동 장부 및 엑셀 내역 관리 (자동 스크래핑 API 연동 대기중)';
          }
          switch(mod.id) {
            case 'core': return { ...mod, price: (data.priceCore ?? 10000) * (1 - (data.discountCore ?? 0) / 100), originalPrice: data.priceCore ?? 10000, discountRate: data.discountCore ?? 0, desc: updatedDesc };
            case 'scm': return { ...mod, price: (data.priceScm ?? 20000) * (1 - (data.discountScm ?? 0) / 100), originalPrice: data.priceScm ?? 20000, discountRate: data.discountScm ?? 0, desc: updatedDesc };
            case 'finance': return { ...mod, price: (data.priceFinance ?? 30000) * (1 - (data.discountFinance ?? 0) / 100), originalPrice: data.priceFinance ?? 30000, discountRate: data.discountFinance ?? 0, desc: updatedDesc };
            case 'sales': return { ...mod, price: (data.priceSales ?? 20000) * (1 - (data.discountSales ?? 0) / 100), originalPrice: data.priceSales ?? 20000, discountRate: data.discountSales ?? 0, desc: updatedDesc };
            case 'production': return { ...mod, price: (data.priceProduction ?? 25000) * (1 - (data.discountProduction ?? 0) / 100), originalPrice: data.priceProduction ?? 25000, discountRate: data.discountProduction ?? 0, desc: updatedDesc };
            case 'hr': return { ...mod, price: (data.priceHr ?? 20000) * (1 - (data.discountHr ?? 0) / 100), originalPrice: data.priceHr ?? 20000, discountRate: data.discountHr ?? 0, desc: updatedDesc };
            case 'approval': return { ...mod, price: (data.priceApproval ?? 15000) * (1 - (data.discountApproval ?? 0) / 100), originalPrice: data.priceApproval ?? 15000, discountRate: data.discountApproval ?? 0, desc: updatedDesc };
            default: return { ...mod, desc: updatedDesc };
          }
        }));
        setAiPricingConfig({
          pricePerToken: data.pricePerToken ?? 1.5,
          discountToken1k: data.discountToken1k ?? 10,
          discountToken3k: data.discountToken3k ?? 20,
          discountToken5k: data.discountToken5k ?? 30
        });
      }
    });
    return () => unsubscribe();
  }, [isAutoScrapingReady]);

  useEffect(() => {
    if (appUser?.activeModules) {
      const currentSelection: Record<string, boolean> = { core: true };
      Object.entries(appUser.activeModules).forEach(([key, val]) => {
        if (val.status === 'ACTIVE') currentSelection[key] = true;
      });
      setSelectedModules(currentSelection);
    }
  }, [appUser]);

  const toggleModule = (id: string) => {
    if (id === 'core') return;
    setSelectedModules(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };


  const calculateAiTokenPrice = (amount: number) => {
    let discountRate = 0;
    if (amount >= 5000) discountRate = aiPricingConfig.discountToken5k;
    else if (amount >= 3000) discountRate = aiPricingConfig.discountToken3k;
    else if (amount >= 1000) discountRate = aiPricingConfig.discountToken1k;

    const originalPrice = amount * aiPricingConfig.pricePerToken;
    const finalPrice = Math.floor(originalPrice * (1 - discountRate / 100));
    
    return { originalPrice, finalPrice, discountRate };
  };

  const calculateTotal = () => {
    let basePrice = 0;
    let optionalCount = 0;

    modules.forEach(mod => {
      if (selectedModules[mod.id]) {
        basePrice += mod.price;
        if (!mod.required) optionalCount++;
      }
    });

    let discountRate = 0;
    if (optionalCount >= 6) {
      discountRate = 0.25;
    } else if (optionalCount >= 3) {
      discountRate = 0.10;
    }

    const discountAmount = Math.floor(basePrice * discountRate);
    let finalPrice = basePrice - discountAmount;
    
    let appliedCredits = 0;
    if (serviceCredits > 0) {
      if (serviceCredits >= finalPrice) {
        appliedCredits = finalPrice;
        finalPrice = 0;
      } else {
        appliedCredits = serviceCredits;
        finalPrice -= serviceCredits;
      }
    }

    return { basePrice, discountAmount, finalPrice, discountRate, appliedCredits };
  };

  const { basePrice, discountAmount, finalPrice, discountRate, appliedCredits } = calculateTotal();

  const handleSubscribe = async () => {
    if (!agreePenalty) {
      toast.error(t('중도 해지 및 환불 불가 정책에 동의해 주세요.'));
      return;
    }

    if (finalPrice === 0) {
      try {
        const token = await auth.currentUser?.getIdToken();
        const res = await fetch("/api/portone/pay-with-credits", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            selectedModules,
            totalAmount: appliedCredits
          })
        });

        const data = await res.json();
        if (!res.ok) throw new Error(data.error || t('크레딧 결제 실패'));

        toast.success(t('보유 크레딧만으로 100% 결제가 완료되어 모듈 구독이 즉시 활성화되었습니다!'));
        setTimeout(() => window.location.reload(), 1500);
        return;
      } catch (err: any) {
        toast.error(err.message || t('크레딧 결제 중 오류가 발생했습니다.'));
        return;
      }
    }

    if (!(window as any).PortOne) {
      toast.error(t('결제 모듈을 불러올 수 없습니다. 화면을 새로고침해 주세요.'));
      return;
    }

    const paymentId = `subscription_${new Date().getTime()}`;

    try {
      const response = await (window as any).PortOne.requestPayment({
        storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID,
        channelKey: process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY,
        paymentId: paymentId,
        orderName: '코빌원 모듈 구독 결제 (크레딧 차감 적용)',
        totalAmount: finalPrice,
        currency: "CURRENCY_KRW",
        payMethod: "CARD",
        customer: {
          customerId: appUser?.uid || "guest",
          fullName: appUser?.user_name || '고객',
          phoneNumber: '010-0000-0000',
          email: appUser?.email || ''
        },
        redirectUrl: window.location.origin + window.location.pathname + '?success=true'
      });

      if (response?.code != null) {
        toast.error(`결제 실패: ${response.message}`);
        return;
      }

      toast.success(t('크레딧 차감 후 차액 결제가 완료되었습니다!'));
    } catch (err) {
      toast.error(t('결제 중 오류가 발생했습니다.'));
      console.error(err);
    }
  };

  const handleChargeTokens = async () => {
    if (aiTokenAmount < 100) {
      setAiTokenAmount(100);
      toast.error(t("낱개 충전은 최소 100개부터 가능합니다. 100개로 자동 보정되었습니다."));
      return;
    }

    const { finalPrice } = calculateAiTokenPrice(aiTokenAmount);

    if (!(window as any).PortOne) {
      toast.error(t('결제 모듈을 불러올 수 없습니다. 화면을 새로고침해 주세요.'));
      return;
    }

    setIsChargingTokens(true);
    const paymentId = `tokens_${new Date().getTime()}`;

    try {
      const response = await (window as any).PortOne.requestPayment({
        storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID,
        channelKey: process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY,
        paymentId: paymentId,
        orderName: `AI 토큰 충전 (${aiTokenAmount.toLocaleString()} Tokens)`,
        totalAmount: finalPrice,
        currency: "CURRENCY_KRW",
        payMethod: "CARD",
        customer: {
          customerId: appUser?.uid || "guest",
          fullName: appUser?.user_name || '고객',
          phoneNumber: '010-0000-0000',
          email: appUser?.email || ''
        },
        redirectUrl: window.location.origin + window.location.pathname + '?success=true'
      });

      if (response?.code != null) {
        toast.error(`결제 실패: ${response.message}`);
        setIsChargingTokens(false);
        return;
      }

      toast.success(t(`${aiTokenAmount.toLocaleString()} Tokens 충전 결제가 완료되었습니다! (토큰 잔액이 곧 업데이트됩니다.)`));
      setTimeout(() => window.location.reload(), 1500);
    } catch (err) {
      toast.error(t('결제 중 오류가 발생했습니다.'));
      console.error(err);
    } finally {
      setIsChargingTokens(false);
    }
  };

  return (
    <div className="p-6 md:p-10 max-w-7xl mx-auto">
        <h1 className="text-3xl font-black mb-2">{t('구독 및 빌링 설정')}</h1>
      {trialDaysLeft > 0 && (
        <div className="mb-6 p-4 rounded-2xl bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 text-white shadow-lg flex flex-col md:flex-row items-start md:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="text-2xl">🎉</span>
            <div>
              <div className="font-extrabold text-base">{t('신규 및 체험 고객 무상 전 모듈 100% 무제한 무료 제공!')}</div>
              <div className="text-xs text-blue-100 mt-0.5">{t(`체험 기간 동안은 별도 결제 없이 전 메뉴(창고, SCM, 회계, 영업, 생산, 인사, 결재)를 자유롭게 이용하실 수 있습니다.`)}</div>
            </div>
          </div>
          <span className="px-3 py-1 bg-white/20 backdrop-blur-md rounded-full text-xs font-bold shrink-0">{trialDaysLeft}{t('일 남음')}</span>
        </div>
      )}

      {/* 보유 크레딧 및 AI 토큰 실시간 배지 */}
      <div className="mb-4 p-4 rounded-2xl bg-gradient-to-r from-emerald-500/10 via-teal-500/10 to-emerald-500/10 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-emerald-600 text-white rounded-xl font-bold">
            💳
          </div>
          <div>
            <div className="text-xs font-bold text-emerald-600 dark:text-emerald-400 uppercase tracking-wider">{t('보유 서비스 크레딧 & AI 잔여 토큰')}</div>
            <div className="text-lg font-black text-neutral-900 dark:text-white">
              {formatCurrency(serviceCredits)} <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400">({t('SLA 보상 & 보유 크레딧')})</span>
            </div>
          </div>
        </div>
        <div className="text-right">
          <div className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">{t('AI RAG 잔여 토큰 (AI 회의 & 사내 지식검색 전용)')}</div>
          <div className="text-base font-extrabold text-purple-600 dark:text-purple-400">
            {(appUser?.ai_token_balance ?? 10000).toLocaleString()} Tokens
          </div>
        </div>
      </div>
      {/* AI 토큰 기능별 소모 기준 및 안내 카드 (이모지 제거) */}
      <div className="mb-6 p-4 rounded-2xl bg-purple-50/60 dark:bg-purple-950/20 border border-purple-200 dark:border-purple-800/50 space-y-3">
        <div className="flex items-center justify-between border-b border-purple-200 dark:border-purple-800/50 pb-2">
          <span className="font-extrabold text-sm text-purple-900 dark:text-purple-300">{t('AI 기능별 토큰 차감 기준 안내')}</span>
          <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 bg-emerald-100 dark:bg-emerald-950/50 px-2.5 py-0.5 rounded-full">
            {t('답변 실패/오류 시 0개 차감 (100% 무료 보장)')}
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-neutral-600 dark:text-neutral-300 font-medium">
          <div className="p-2.5 bg-white dark:bg-neutral-900 rounded-xl border border-purple-100 dark:border-purple-900/30">
            <span className="block font-bold text-neutral-900 dark:text-white">{t('AI ERP 지식검색 (RAG)')}</span>
            <span className="text-purple-600 dark:text-purple-400 font-black">5 Tokens</span> {t('/ 1회 질문')}
          </div>
          <div className="p-2.5 bg-white dark:bg-neutral-900 rounded-xl border border-purple-100 dark:border-purple-900/30">
            <span className="block font-bold text-neutral-900 dark:text-white">{t('AI 자동 요약 & 보고서')}</span>
            <span className="text-purple-600 dark:text-purple-400 font-black">10 Tokens</span> {t('/ 1회 요약')}
          </div>
          <div className="p-2.5 bg-white dark:bg-neutral-900 rounded-xl border border-purple-100 dark:border-purple-900/30">
            <span className="block font-bold text-neutral-900 dark:text-white">{t('온라인 AI 회의실 실시간 번역')}</span>
            <span className="text-purple-600 dark:text-purple-400 font-black">20 Tokens</span> {t('/ 1분')}
          </div>
        </div>
      </div>

      {/* Real-time Staff Limit Info Banner */}
      <div className="mb-8 p-4 rounded-2xl bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-purple-500/10 border border-blue-200 dark:border-blue-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-blue-600 text-white rounded-xl font-bold text-lg shadow-sm">
            👥
          </div>
          <div>
            <div className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">{t('직원 수 자동 산정 안내')}</div>
            <div className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <span>{t('이용 가능 인원:')}</span>
              <span className="text-blue-600 dark:text-blue-400 text-2xl font-extrabold">
                {appUser?.planType === 'COMPANY_UNLIMITED' ? '무제한 (9999명)' : `총 ${5 + (Object.values(selectedModules).filter(Boolean).length * 5)}명`}
              </span>
            </div>
          </div>
        </div>
        <div className="text-xs text-neutral-500 dark:text-neutral-400 bg-white/80 dark:bg-neutral-900/80 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800">
          <strong>{t('기본 5명')}</strong> {t('+ 선택 모듈당')} <strong>{t('+5명씩 실시간 자동 추가')}</strong>{t('됩니다!')}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-xl font-bold mb-4">{t('선택 가능한 ERP 모듈')}</h2>
          {modules.map(mod => {
            const isSelected = selectedModules[mod.id];
            return (
              <div 
                key={mod.id}
                onClick={() => toggleModule(mod.id)}
                className={`p-5 border-2 rounded-2xl transition-all flex items-start gap-4 ${
                  mod.required ? 'opacity-90 bg-neutral-50 dark:bg-neutral-900/50 cursor-default' : 'cursor-pointer hover:border-blue-400'
                } ${
                  isSelected 
                    ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-900/10 shadow-sm' 
                    : 'border-neutral-200 dark:border-neutral-800'
                }`}
              >
                {/* 시인성 높은 사각형 모듈 선택 체크박스 UI */}
                <div className={`mt-1 w-6 h-6 rounded-lg border-2 flex items-center justify-center shrink-0 transition-colors ${
                  isSelected 
                    ? 'bg-blue-600 border-blue-600 text-white shadow-sm' 
                    : 'border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-900'
                }`}>
                  {isSelected && <Check className="w-4 h-4 stroke-[3]" />}
                </div>

                <div className="flex-1">
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center mb-1 gap-2">
                    <div className="flex items-center gap-2">
                      <div className="text-blue-600 dark:text-blue-400">{mod.icon}</div>
                      <h3 className="font-bold text-lg">{mod.nameKey && t(mod.nameKey) !== mod.nameKey ? t(mod.nameKey) : t(mod.name)}</h3>
                      {isSelected && (
                        <span className="px-2 py-0.5 bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 rounded-md text-xs font-bold">
                          ✓ {t('선택됨')}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      {mod.discountRate > 0 && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-red-500 bg-red-50 dark:bg-red-900/20 px-2 py-0.5 rounded-full">{mod.discountRate}{t('% 할인')}</span>
                          <span className="text-sm text-neutral-400 line-through">{mod.originalPrice ? formatCurrency(mod.originalPrice) : ""}</span>
                        </div>
                      )}
                      <span className="font-bold text-lg whitespace-nowrap">{formatCurrency(mod.price)}<span className="text-sm text-neutral-500 font-normal">{t('/월')}</span></span>
                    </div>
                  </div>
                  <p className="text-sm text-neutral-500 dark:text-neutral-400">{mod.descKey && t(mod.descKey) !== mod.descKey ? t(mod.descKey) : t(mod.desc)}</p>
                </div>
              </div>
            );
          })}

          {/* AI 토큰 충전 UI 섹션 */}
          <div className="mt-12 p-6 bg-purple-50/50 dark:bg-purple-900/10 border-2 border-purple-200 dark:border-purple-800/50 rounded-3xl">
            <h2 className="text-xl font-bold mb-2 flex items-center gap-2 text-purple-900 dark:text-purple-300">
              <span className="text-2xl">⚡</span>
              {t('AI 토큰 실시간 낱개 충전')}
            </h2>
            <p className="text-sm text-purple-600 dark:text-purple-400 mb-6">
              {t('최소 100개부터 원하는 만큼 자유롭게 충전하세요. 구매 수량이 많아질수록 실시간 할인율이 적용됩니다.')}
            </p>
            
            {/* 빠른 선택 키 */}
            <div className="grid grid-cols-3 gap-3 mb-6">
              <button 
                onClick={() => setAiTokenAmount(1000)}
                className={`py-3 rounded-xl font-bold transition-all border-2 ${aiTokenAmount === 1000 ? 'border-purple-600 bg-purple-600 text-white shadow-md' : 'border-purple-200 dark:border-purple-800 bg-white dark:bg-neutral-900 text-purple-700 dark:text-purple-300 hover:border-purple-400'}`}
              >
                1,000 Tokens
              </button>
              <button 
                onClick={() => setAiTokenAmount(3000)}
                className={`py-3 rounded-xl font-bold transition-all border-2 ${aiTokenAmount === 3000 ? 'border-purple-600 bg-purple-600 text-white shadow-md' : 'border-purple-200 dark:border-purple-800 bg-white dark:bg-neutral-900 text-purple-700 dark:text-purple-300 hover:border-purple-400'}`}
              >
                3,000 Tokens
              </button>
              <button 
                onClick={() => setAiTokenAmount(5000)}
                className={`py-3 rounded-xl font-bold transition-all border-2 ${aiTokenAmount === 5000 ? 'border-purple-600 bg-purple-600 text-white shadow-md' : 'border-purple-200 dark:border-purple-800 bg-white dark:bg-neutral-900 text-purple-700 dark:text-purple-300 hover:border-purple-400'}`}
              >
                5,000 Tokens
              </button>
            </div>

            {/* 수량 자유 입력창 */}
            <div className="mb-6">
              <label className="block text-sm font-bold text-neutral-700 dark:text-neutral-300 mb-2">
                {t('충전 수량 (최소 100개)')}
              </label>
              <div className="relative">
                <input 
                  type="number"
                  min="100"
                  value={aiTokenAmount}
                  onChange={(e) => {
                    const val = parseInt(e.target.value, 10);
                    setAiTokenAmount(isNaN(val) ? 0 : val);
                  }}
                  onBlur={() => {
                    if (aiTokenAmount < 100) {
                      setAiTokenAmount(100);
                      toast.info(t('최소 충전 수량은 100개입니다.'));
                    }
                  }}
                  className="w-full text-center text-3xl font-black text-purple-900 dark:text-purple-100 bg-white dark:bg-black border-2 border-purple-300 dark:border-purple-700 rounded-2xl py-4 focus:outline-none focus:ring-4 focus:ring-purple-500/20"
                />
                <span className="absolute right-6 top-1/2 -translate-y-1/2 font-bold text-purple-400">Tokens</span>
              </div>
            </div>

            {/* 실시간 단가 및 할인율 정보 */}
            <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-purple-100 dark:border-purple-900/30">
              <div className="flex justify-between items-center mb-3 text-sm text-neutral-500">
                <span>{t('총 상품 금액')} ({formatCurrency(aiPricingConfig.pricePerToken)}{t('/개')})</span>
                <span className="line-through">{formatCurrency(calculateAiTokenPrice(aiTokenAmount).originalPrice)}</span>
              </div>
              <div className="flex justify-between items-center mb-4 font-bold text-purple-600">
                <div className="flex items-center gap-2">
                  <span>{t('실시간 구간 할인')}</span>
                  {calculateAiTokenPrice(aiTokenAmount).discountRate > 0 && (
                    <span className="bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 px-2 py-0.5 rounded-full text-xs">
                      {calculateAiTokenPrice(aiTokenAmount).discountRate}% {t('적용')}
                    </span>
                  )}
                </div>
                <span>
                  - {formatCurrency((calculateAiTokenPrice(aiTokenAmount).originalPrice - calculateAiTokenPrice(aiTokenAmount).finalPrice))}
                </span>
              </div>
              <div className="border-t border-dashed border-purple-200 dark:border-purple-800 pt-4 flex justify-between items-end">
                <span className="font-bold text-neutral-900 dark:text-white">{t('결제 금액')}</span>
                <span className="text-3xl font-black text-purple-600">
                  {formatCurrency(calculateAiTokenPrice(aiTokenAmount).finalPrice)}
                </span>
              </div>
            </div>
          </div>
        </div>

        <div>
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 sticky top-24 shadow-md">
            <h2 className="text-xl font-bold mb-6">{t('월 결제 예정액')}</h2>
            <div className="space-y-3 mb-6">
              <div className="flex justify-between text-neutral-600 dark:text-neutral-400 font-medium">
                <span>{t('선택된 모듈 금액')}</span>
                <span>{formatCurrency(basePrice)}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-blue-600 font-bold bg-blue-50 dark:bg-blue-900/20 p-3 rounded-xl">
                  <span>{t('다중 모듈 할인 (')}{discountRate * 100}%)</span>
                  <span>- {formatCurrency(discountAmount)}</span>
                </div>
              )}
              {serviceCredits > 0 && (
                <div className="flex justify-between text-green-600 font-bold bg-green-50 dark:bg-green-900/20 p-3 rounded-xl">
                  <span>{t('SLA 서비스 크레딧 적용')}</span>
                  <span>- {formatCurrency(appliedCredits)}</span>
                </div>
              )}
            </div>

            <div className="flex justify-between items-end mb-6">
              <span className="text-lg font-bold">{t('최종 결제 금액')}</span>
              <div className="text-right">
                <span className="text-3xl font-extrabold text-blue-600 tracking-tight">{formatCurrency(finalPrice)}</span>
                <span className="text-sm text-neutral-500 block mt-1">{t('/ 월 (VAT 포함)')}</span>
              </div>
            </div>

            <div className="mb-6 p-4 bg-red-50/50 dark:bg-red-900/10 rounded-xl border border-red-100 dark:border-red-900/30">
              <label className="flex items-start gap-3 cursor-pointer">
                <input 
                  type="checkbox" 
                  className="mt-1 w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500 shrink-0"
                  checked={agreePenalty}
                  onChange={(e) => setAgreePenalty(e.target.checked)}
                />
                <span className="text-sm text-neutral-700 dark:text-neutral-300 leading-tight">
                  {t('[필수] 결제 후 7일이 경과했거나 시스템 사용 이력이 존재할 경우 당월 중도 환불 및 일할 정산은 전면 불가함을 확인하였으며, 서비스 환불 정책에 동의합니다.')}
                </span>
              </label>
            </div>

            <button 
              onClick={handleSubscribe}
              disabled={!agreePenalty}
              className={`w-full py-4 font-bold rounded-xl flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg active:scale-[0.98] ${
                agreePenalty 
                  ? 'bg-blue-600 hover:bg-blue-700 text-white' 
                  : 'bg-neutral-200 dark:bg-neutral-800 text-neutral-400 cursor-not-allowed'
              }`}
            >
              <CheckCircle2 className="w-5 h-5" />
              {t('결제 및 구독 활성화')}
            </button>

            {/* 결제 버튼 하단 크레딧 잔액 컴팩트 배지 */}
            <div className="mt-3 p-2.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-300">
                💳 {t('보유 SLA 크레딧')}
              </span>
              <span className="font-extrabold text-emerald-600 dark:text-emerald-400 font-mono text-sm">
                {formatCurrency(serviceCredits)}{t('원')}
              </span>
            </div>

            <p className="text-xs text-center text-neutral-400 mt-3 leading-relaxed">
              {t('구독 활성화 시 카드 정보가 안전하게 저장되며, 매월 동일한 일자에 자동 결제됩니다. 언제든지 설정에서 구독을 해지하실 수 있습니다.')}
            </p>

            {/* 단건 결제 버튼 */}
            <div className="mt-8 p-5 bg-purple-50 dark:bg-purple-900/10 border border-purple-200 dark:border-purple-800 rounded-2xl">
              <h3 className="font-bold text-purple-900 dark:text-purple-300 mb-3 text-center">{t('선택한 AI 토큰 단건 결제')}</h3>
              <button 
                onClick={handleChargeTokens}
                disabled={isChargingTokens || aiTokenAmount < 100}
                className={`w-full py-4 font-bold rounded-xl flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg ${
                  aiTokenAmount >= 100 ? 'bg-purple-600 hover:bg-purple-700 text-white' : 'bg-neutral-300 text-neutral-500 cursor-not-allowed'
                }`}
              >
                {isChargingTokens ? (
                  <span className="animate-spin text-xl">⏳</span>
                ) : (
                  <span className="text-xl">⚡</span>
                )}
                {isChargingTokens ? t('결제 진행 중...') : t(`${aiTokenAmount.toLocaleString()} Tokens 충전하기`)}
              </button>
            </div>


            {/* 구독 해지 및 서비스 정책 안내 */}
            <div className="mt-6 p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed border border-neutral-100 dark:border-neutral-800 space-y-1">
              <h4 className="font-bold text-neutral-700 dark:text-neutral-300 mb-2">{t('구독 해지 및 서비스 정책 안내')}</h4>
              <p>• <strong>{t('14일 무상 테스트 제공:')}</strong> {t('코빌원은 결제 전 14일간의 전체 모듈 무제한 무료 체험 기간을 선제 제공합니다.')}</p>
              <p>• <strong>{t('정기 자동결제 해지:')}</strong> {t('결제 후 서비스 이용 특성상 중도 환불은 제공되지 않으며, 구독 해지 신청 시 해당 결제 주기 종료일까지 서비스 정상 이용 후 익월부터 자동 결제가 정지됩니다.')}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
