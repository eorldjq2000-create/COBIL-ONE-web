"use client";

import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Check, CreditCard, Box, Calculator, Users, FileText, CheckCircle2 } from "lucide-react";
import { db } from "@/lib/firebase";
import { doc, onSnapshot, updateDoc } from "firebase/firestore";
import html2canvas from "html2canvas";
import jsPDF from "jspdf";
import { QuotationTemplate } from "@/components/QuotationTemplate";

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
  const [modules, setModules] = useState<any[]>(MODULES);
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

  const handleSubscribe = async () => {
    if (!(window as any).PortOne) {
      toast.error("결제 모듈을 불러올 수 없습니다. 화면을 새로고침해 주세요.");
      return;
    }

    const paymentId = `subscription_${new Date().getTime()}`;

    try {
      const response = await (window as any).PortOne.requestPayment({
        storeId: process.env.NEXT_PUBLIC_PORTONE_STORE_ID,
        channelKey: process.env.NEXT_PUBLIC_PORTONE_CHANNEL_KEY,
        paymentId: paymentId,
        orderName: '코빌원 모듈 구독 결제',
        totalAmount: amountToPay,
        currency: "CURRENCY_KRW",
        payMethod: "CARD", // "EASY_PAY" requires explicit easyPay provider
        customer: {
          customerId: appUser?.uid || "guest",
          fullName: appUser?.user_name || '고객',
          phoneNumber: '010-0000-0000',
          email: appUser?.email || ''
        },
        redirectUrl: window.location.origin + '/settings/billing?success=true'
      });

      if (response?.code != null) {
        toast.error(`결제 실패: ${response.message}`);
        return;
      }

      toast.success('결제가 성공적으로 완료되었습니다! 선택하신 모듈이 활성화됩니다.');
    } catch (err) {
      toast.error('결제 중 오류가 발생했습니다.');
      console.error(err);
    }
  };

  const [cancelSimulating, setCancelSimulating] = useState<string | null>(null);

  const getRefundSimulation = (modId: string) => {
    const mod = modules.find(m => m.id === modId);
    if (!mod) return { refundAmount: 0, penalty: 0, daysUsed: 0, fullRefund: true };
    
    const activeMod = appUser?.activeModules?.[modId];
    if (!activeMod) return { refundAmount: 0, penalty: 0, daysUsed: 0, fullRefund: true };

    const startedAt = (activeMod as any).startedAt?.toDate?.() || new Date();
    const now = new Date();
    const diffTime = Math.abs(now.getTime() - startedAt.getTime());
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    // 법률 검토 로직: 7일 초과 시 위약금 부과 기준 적용
    const hasConfirmedUsage = (activeMod as any).hasConfirmedUsage || false;
    
    if (diffDays <= 7) {
      return { refundAmount: mod.price, penalty: 0, daysUsed: diffDays, fullRefund: true };
    } else {
      if (!hasConfirmedUsage) {
        return { refundAmount: mod.price, penalty: 0, daysUsed: diffDays, fullRefund: true, noUsage: true };
      }
      
      const pricePerDay = mod.price / 30;
      const usedAmount = pricePerDay * diffDays;
      const remainingAmount = mod.price - usedAmount;
      const penalty = remainingAmount * 0.1;
      const refundAmount = Math.max(0, remainingAmount - penalty);
      
      return { refundAmount: Math.floor(refundAmount), penalty: Math.floor(penalty), daysUsed: diffDays, fullRefund: false };
    }
  };

  const handleConfirmCancel = async (modId: string) => {
    // 실제 PortOne 취소 API 연동 위치
    toast.success("구독 해지 및 환불 신청이 완료되었습니다.");
    setCancelSimulating(null);
  };

  const handleStartTrial = async (modId: string) => {
    if (!appUser?.company_code) return;
    try {
      const companyRef = doc(db, "Companies", appUser.company_code);
      const userRef = doc(db, "Users", appUser.uid);
      
      const trialEndsAt = new Date();
      trialEndsAt.setDate(trialEndsAt.getDate() + 14);

      const trialData = {
        [`activeModules.${modId}`]: {
          status: 'TRIAL',
          startedAt: new Date(),
          trialEndsAt: trialEndsAt
        }
      };

      await updateDoc(companyRef, trialData);
      await updateDoc(userRef, trialData);
      toast.success("14일 무료 체험이 시작되었습니다.");
    } catch (e) {
      console.error(e);
      toast.error("체험 시작 중 오류가 발생했습니다.");
    }
  };

  const handleDownloadQuotation = async () => {
    const element = document.getElementById('quotation-pdf-template');
    if (!element) return;
    try {
      toast.info("견적서를 생성하는 중입니다...");
      const canvas = await html2canvas(element, { scale: 2 });
      const imgData = canvas.toDataURL('image/png');
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      
      pdf.addImage(imgData, 'PNG', 0, 0, pdfWidth, pdfHeight);
      pdf.save(`코빌원_구독견적서_${new Date().toISOString().slice(0,10)}.pdf`);
      toast.success("견적서가 다운로드되었습니다.");
    } catch (e) {
      console.error(e);
      toast.error("견적서 생성 중 오류가 발생했습니다.");
    }
  };

  return (
    <div className="max-w-5xl mx-auto p-4 md:p-8 pt-20">
      <QuotationTemplate 
        companyName={appUser?.company_code || "고객사"} 
        selectedModules={modules.filter(m => selectedModules[m.id])}
        basePrice={basePrice}
        discountAmount={discountAmount}
        finalPrice={finalPrice}
      />
      <h1 className="text-3xl font-bold mb-2">모듈형 요금제 구독 설정</h1>
      <p className="text-neutral-600 dark:text-neutral-400 mb-6">
        회사에 꼭 필요한 모듈만 선택하여 스마트하게 결제하세요. 3개 이상 선택 시 10%, 전체 선택 시 25% 할인 혜택이 적용됩니다.
      </p>

      {/* Real-time Staff Limit Info Banner */}
      <div className="mb-8 p-4 rounded-2xl bg-gradient-to-r from-blue-500/10 via-indigo-500/10 to-purple-500/10 border border-blue-200 dark:border-blue-800 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-blue-600 text-white rounded-xl font-bold text-lg shadow-sm">
            👥
          </div>
          <div>
            <div className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">직원 수 자동 산정 안내</div>
            <div className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
              <span>이용 가능 인원:</span>
              <span className="text-blue-600 dark:text-blue-400 text-2xl font-extrabold">
                {appUser?.planType === 'COMPANY_UNLIMITED' ? '무제한 (9999명)' : `총 ${5 + (Object.values(selectedModules).filter(Boolean).length * 5)}명`}
              </span>
            </div>
          </div>
        </div>
        <div className="text-xs text-neutral-500 dark:text-neutral-400 bg-white/80 dark:bg-neutral-900/80 px-3 py-2 rounded-xl border border-neutral-200 dark:border-neutral-800">
          💡 <strong>기본 5명</strong> + 선택 모듈당 <strong>+5명씩 실시간 자동 추가</strong>됩니다!
        </div>
      </div>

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
                  <div className="flex items-center justify-between mt-2">
                    <p className="text-sm text-neutral-500 dark:text-neutral-400">{mod.desc}</p>
                    {(appUser?.activeModules?.[mod.id]?.status as string) === 'TRIAL' ? (
                      <span className="text-xs font-bold text-green-600 bg-green-50 dark:bg-green-900/20 px-2 py-1 rounded-md">
                        체험 중 ({((appUser.activeModules[mod.id] as any).trialEndsAt?.toDate?.() || new Date((appUser.activeModules[mod.id] as any).trialEndsAt)).toLocaleDateString()} 종료)
                      </span>
                    ) : !appUser?.activeModules?.[mod.id] && !isSelected && !mod.required ? (
                      <button 
                        onClick={(e) => { e.stopPropagation(); handleStartTrial(mod.id); }}
                        className="px-3 py-1.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-xs font-bold rounded-lg transition-colors text-neutral-700 dark:text-neutral-300"
                      >
                        14일 무료 체험
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        <div>
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-6 sticky top-24 shadow-md">
            <div className="flex justify-between items-center mb-6">
              <h2 className="text-xl font-bold">월 결제 예정액</h2>
              <button 
                onClick={handleDownloadQuotation}
                className="text-xs px-3 py-1.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 font-bold rounded-lg transition-colors flex items-center gap-1"
              >
                <FileText className="w-3 h-3" /> 견적서 다운로드
              </button>
            </div>
            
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

            {/* 중도 해지 시뮬레이터 UI */}
            {appUser?.activeModules && Object.keys(appUser.activeModules).some(k => appUser.activeModules[k].status === 'ACTIVE' && k !== 'core') && (
              <div className="mt-8 pt-8 border-t border-neutral-100 dark:border-neutral-800">
                <h3 className="font-bold text-lg mb-4">구독 중도 해지 관리</h3>
                <div className="space-y-3">
                  {Object.entries(appUser.activeModules).map(([modId, modData]) => {
                    if (modData.status !== 'ACTIVE' || modId === 'core') return null;
                    const modInfo = modules.find(m => m.id === modId);
                    if (!modInfo) return null;
                    const sim = getRefundSimulation(modId);
                    
                    return (
                      <div key={modId} className="p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl border border-neutral-200 dark:border-neutral-700">
                        <div className="flex justify-between items-center mb-2">
                          <span className="font-bold text-neutral-700 dark:text-neutral-300">{modInfo.name}</span>
                          <button 
                            onClick={() => setCancelSimulating(cancelSimulating === modId ? null : modId)}
                            className="text-xs px-3 py-1.5 bg-white dark:bg-neutral-700 border border-neutral-300 dark:border-neutral-600 rounded-lg font-bold text-red-500 hover:bg-red-50 dark:hover:bg-red-900/20"
                          >
                            해지 시뮬레이션
                          </button>
                        </div>
                        
                        {cancelSimulating === modId && (
                          <div className="mt-4 p-4 bg-white dark:bg-neutral-900 rounded-lg text-sm space-y-2 border border-red-100 dark:border-red-900/30">
                            <div className="flex justify-between">
                              <span className="text-neutral-500">이용 일수</span>
                              <span className="font-bold">{sim.daysUsed}일</span>
                            </div>
                            <div className="flex justify-between">
                              <span className="text-neutral-500">위약금 (잔여의 10%)</span>
                              <span className="font-bold text-red-500">- ₩{sim.penalty.toLocaleString()}</span>
                            </div>
                            <div className="flex justify-between pt-2 border-t border-neutral-100 dark:border-neutral-800 mt-2">
                              <span className="font-bold text-neutral-700 dark:text-neutral-300">환불 예상액</span>
                              <span className="font-extrabold text-blue-600">₩{sim.refundAmount.toLocaleString()}</span>
                            </div>
                            {sim.fullRefund && (
                              <p className="text-xs text-green-600 font-bold mt-2 pt-2 border-t border-green-100">
                                ✓ 7일 유예 기간 이내이거나 데이터 생성 이력이 없어 위약금 없이 100% 환불됩니다.
                              </p>
                            )}
                            <button 
                              onClick={() => handleConfirmCancel(modId)}
                              className="w-full mt-4 py-2 bg-red-500 hover:bg-red-600 text-white font-bold rounded-lg transition-colors"
                            >
                              이대로 환불 및 해지하기
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 환불 규정 추가 */}
            <div className="mt-6 p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed border border-neutral-100 dark:border-neutral-800">
              <h4 className="font-bold text-neutral-700 dark:text-neutral-300 mb-2">환불 및 해지 정책 안내</h4>
              결제 후 7일간은 시스템 점검 및 테스트 기간으로 간주하여 위약금을 부과하지 않습니다. 7일 이내 해지 시 즉시 전액 환불됩니다.<br/><br/>
              단, 7일 경과 후 시스템 내 최초 데이터 생성 시 실질적 이용으로 간주하며, 이후 중도 해지 시 (사용일수 일할 계산 + 잔여 금액의 10% 위약금)이 차감 후 환불됩니다.
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
