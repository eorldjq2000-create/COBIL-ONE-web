"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Check, CreditCard, Box, Calculator, Users, FileText, CheckCircle2 } from "lucide-react";
import { db } from "@/lib/firebase";
import { doc, onSnapshot } from "firebase/firestore";

declare global {
  interface Window {
    IMP?: any;
  }
}

const MODULES = [
  { id: 'core', name: '기본 플랫폼 (필수)', price: 10000, required: true, icon: <Box className="w-5 h-5" />, desc: '창고, 재고 입출고, 사내 캘린더, 사내톡' },
  { id: 'finance', name: '스마트 회계 & 세무', price: 30000, required: false, icon: <Calculator className="w-5 h-5" />, desc: '자동 전표, 통장 스크래핑, 세금계산서' },
  { id: 'sales', name: '영업 & 구매 사이클', price: 20000, required: false, icon: <CreditCard className="w-5 h-5" />, desc: '견적-주문-출하 연계, 단가표, 포털' },
  { id: 'production', name: '생산 & 다단계 BOM', price: 25000, required: false, icon: <Box className="w-5 h-5" />, desc: 'BOM 등록, 백플러시 자동 역산' },
  { id: 'hr', name: '인사 & 급여', price: 20000, required: false, icon: <Users className="w-5 h-5" />, desc: '스마트 근태, 각종 수당 계산, 급여 명세서' },
  { id: 'approval', name: '전자결재 & 통제', price: 15000, required: false, icon: <FileText className="w-5 h-5" />, desc: '결재 문서 빌더, 전표 자동 반영' },
];

export default function BillingSettingsPage() {
  const { appUser } = useAuth();
  const [modules, setModules] = useState(MODULES);
  const [selectedModules, setSelectedModules] = useState<Record<string, boolean>>({
    core: true,
  });

  useEffect(() => {
    const unsubscribe = onSnapshot(doc(db, "SystemConfig", "Pricing"), (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setModules(prev => prev.map(mod => {
          switch(mod.id) {
            case 'core': return { ...mod, price: (data.priceCore ?? 10000) * (1 - (data.discountCore ?? 0) / 100), originalPrice: data.priceCore ?? 10000, discountRate: data.discountCore ?? 0 };
            case 'finance': return { ...mod, price: (data.priceFinance ?? 30000) * (1 - (data.discountFinance ?? 0) / 100), originalPrice: data.priceFinance ?? 30000, discountRate: data.discountFinance ?? 0 };
            case 'sales': return { ...mod, price: (data.priceSales ?? 20000) * (1 - (data.discountSales ?? 0) / 100), originalPrice: data.priceSales ?? 20000, discountRate: data.discountSales ?? 0 };
            case 'production': return { ...mod, price: (data.priceProduction ?? 25000) * (1 - (data.discountProduction ?? 0) / 100), originalPrice: data.priceProduction ?? 25000, discountRate: data.discountProduction ?? 0 };
            case 'hr': return { ...mod, price: (data.priceHr ?? 20000) * (1 - (data.discountHr ?? 0) / 100), originalPrice: data.priceHr ?? 20000, discountRate: data.discountHr ?? 0 };
            case 'approval': return { ...mod, price: (data.priceApproval ?? 15000) * (1 - (data.discountApproval ?? 0) / 100), originalPrice: data.priceApproval ?? 15000, discountRate: data.discountApproval ?? 0 };
            default: return mod;
          }
        }));
      }
    });
    return () => unsubscribe();
  }, []);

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
    if (id === 'core') return; // core is always required
    setSelectedModules(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const calculateTotal = () => {
    let newBasePrice = 0;
    let newOptionalCount = 0;
    let oldBasePrice = 0;
    let oldOptionalCount = 0;

    modules.forEach(mod => {
      if (selectedModules[mod.id]) {
        newBasePrice += mod.price;
        if (!mod.required) newOptionalCount++;
      }
      const isOwned = appUser?.activeModules?.[mod.id]?.status === 'ACTIVE';
      if (isOwned) {
        oldBasePrice += mod.price;
        if (!mod.required) oldOptionalCount++;
      }
    });

    let newDiscountRate = 0;
    if (newOptionalCount === 5) {
      newDiscountRate = 0.25; // 25% discount for full suite
    } else if (newOptionalCount >= 3) {
      newDiscountRate = 0.10; // 10% discount for 3+ modules
    }

    let oldDiscountRate = 0;
    if (oldOptionalCount === 5) {
      oldDiscountRate = 0.25;
    } else if (oldOptionalCount >= 3) {
      oldDiscountRate = 0.10;
    }

    const newDiscountAmount = Math.floor(newBasePrice * newDiscountRate);
    const newFinalPrice = newBasePrice - newDiscountAmount;

    const oldDiscountAmount = Math.floor(oldBasePrice * oldDiscountRate);
    const oldFinalPrice = oldBasePrice - oldDiscountAmount;

    const amountToPay = Math.max(0, newFinalPrice - oldFinalPrice);

    return { 
      basePrice: newBasePrice, 
      discountAmount: newDiscountAmount, 
      finalPrice: newFinalPrice, 
      discountRate: newDiscountRate,
      amountToPay,
      oldFinalPrice
    };
  };

  const { basePrice, discountAmount, finalPrice, discountRate, amountToPay, oldFinalPrice } = calculateTotal();

  const handleSubscribe = () => {
    if (!window.IMP) {
      toast.error("결제 모듈을 불러올 수 없습니다. 화면을 새로고침해 주세요.");
      return;
    }

    const { IMP } = window;
    IMP.init('imp00000000'); // PortOne Test ID

    IMP.request_pay({
      pg: 'html5_inicis.INIpayTest',
      pay_method: 'card',
      merchant_uid: `subscription_${new Date().getTime()}`,
      name: '코빌원 모듈 구독 결제',
      amount: amountToPay,
      buyer_email: appUser?.email || '',
      buyer_name: appUser?.user_name || '',
      buyer_tel: '010-0000-0000',
      m_redirect_url: window.location.origin + '/settings/billing?success=true'
    }, (rsp: any) => {
      if (rsp.success) {
        toast.success('결제가 성공적으로 완료되었습니다! 선택하신 모듈이 활성화됩니다.');
        // Note: Realistically, the server webhook processes this and updates Firestore.
      } else {
        toast.error(`결제 실패: ${rsp.error_msg}`);
      }
    });
  };

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8 pt-20">
      <h1 className="text-3xl font-bold mb-2">모듈형 요금제 구독 설정</h1>
      <p className="text-neutral-600 dark:text-neutral-400 mb-8">
        회사에 꼭 필요한 모듈만 선택하여 스마트하게 결제하세요. 3개 이상 선택 시 10%, 전체 선택 시 25% 할인 혜택이 적용됩니다.
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-xl font-bold mb-4">선택 가능한 ERP 모듈</h2>
          {[...modules].sort((a, b) => {
            if (a.id === 'core') return -1;
            if (b.id === 'core') return 1;
            return b.price - a.price; // Descending order
          }).map(mod => {
            const isSelected = selectedModules[mod.id];
            return (
              <div 
                key={mod.id}
                onClick={() => toggleModule(mod.id)}
                className={`p-5 border-2 rounded-2xl transition-all flex items-start gap-4 ${
                  mod.required ? 'opacity-80 bg-neutral-50 dark:bg-neutral-900/50 cursor-default' : 'cursor-pointer'
                } ${
                  isSelected 
                    ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-900/10 shadow-sm' 
                    : 'border-neutral-200 dark:border-neutral-800 hover:border-blue-300'
                }`}
              >
                <div className={`mt-1 flex-shrink-0 w-6 h-6 rounded-full border-2 flex items-center justify-center transition-colors ${
                  isSelected ? 'border-blue-600 bg-blue-600' : 'border-neutral-300 dark:border-neutral-700'
                }`}>
                  {isSelected && <Check className="w-4 h-4 text-white" />}
                </div>
                <div className="flex-1">
                  <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center mb-1 gap-2">
                    <div className="flex items-center gap-2">
                      <div className="text-blue-600 dark:text-blue-400">{mod.icon}</div>
                      <h3 className="font-bold text-lg">{mod.name}</h3>
                    </div>
                    <div className="flex flex-col sm:flex-row sm:items-center gap-2">
                      {mod.discountRate > 0 && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-xs font-bold text-red-500 bg-red-50 dark:bg-red-900/20 px-2 py-0.5 rounded-full">{mod.discountRate}% 할인</span>
                          <span className="text-sm text-neutral-400 line-through">₩{mod.originalPrice?.toLocaleString()}</span>
                        </div>
                      )}
                      <span className="font-bold text-lg whitespace-nowrap">₩{mod.price.toLocaleString()}<span className="text-sm text-neutral-500 font-normal">/월</span></span>
                    </div>
                  </div>
                  <p className="text-sm text-neutral-500 dark:text-neutral-400">{mod.desc}</p>
                </div>
              </div>
            );
          })}
        </div>

        <div>
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 sticky top-24 shadow-md">
            <h2 className="text-xl font-bold mb-6">월 결제 예정액</h2>
            
            <div className="space-y-4 mb-6 pb-6 border-b border-neutral-100 dark:border-neutral-800 text-sm">
              <div className="flex justify-between text-neutral-600 dark:text-neutral-400 font-medium">
                <span>선택된 모듈 총 금액</span>
                <span>₩{basePrice.toLocaleString()}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-blue-600 font-bold bg-blue-50 dark:bg-blue-900/20 p-3 rounded-xl">
                  <span>다중 모듈 할인 ({discountRate * 100}%)</span>
                  <span>- ₩{discountAmount.toLocaleString()}</span>
                </div>
              )}
              {oldFinalPrice > 0 && (
                <div className="flex justify-between text-neutral-500 font-medium">
                  <span>기존 사용 중인 모듈 금액 차감</span>
                  <span>- ₩{oldFinalPrice.toLocaleString()}</span>
                </div>
              )}
            </div>

            <div className="flex justify-between items-end mb-8">
              <span className="text-lg font-bold">오늘 추가 결제 금액</span>
              <div className="text-right">
                <span className="text-3xl font-extrabold text-blue-600 tracking-tight">₩{amountToPay.toLocaleString()}</span>
                <span className="text-sm text-neutral-500 block mt-1">/ 일시불 (이후 ₩{finalPrice.toLocaleString()}/월)</span>
              </div>
            </div>

            <button 
              onClick={handleSubscribe}
              disabled={amountToPay === 0}
              className="w-full py-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold rounded-xl flex items-center justify-center gap-2 transition-all shadow-md hover:shadow-lg active:scale-[0.98]"
            >
              <CheckCircle2 className="w-5 h-5" />
              {amountToPay === 0 ? '추가 결제 금액 없음' : '결제 및 구독 활성화'}
            </button>
            <p className="text-xs text-center text-neutral-400 mt-4 leading-relaxed">
              결제 시 정기 결제용 빌링키가 등록되며 매월 자동 결제됩니다.<br/>
              모든 결제 내역은 암호화되어 안전하게 처리됩니다.
            </p>
            
            {/* 환불 규정 추가 */}
            <div className="mt-6 p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed border border-neutral-100 dark:border-neutral-800">
              <h4 className="font-bold text-neutral-700 dark:text-neutral-300 mb-2">환불 및 해지 정책 안내</h4>
              결제일로부터 7일 이내에는 즉시 전액 환불 및 해지가 가능합니다. 단, 상품의 사용 이력이 없는 경우에 한하여 전액 환불을 받을 수 있으며, 이미 서비스를 이용한 상태라면 경과된 기간에 상응하는 이용료 및 위약금을 공제한 후 남은 금액을 환불받게 됩니다.<br/><br/>
              결제 후 7일이 지난 경우에는 당월 사용분을 유지한 후 다음 달부터 정기결제가 해지(청구 중단) 처리됩니다.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
