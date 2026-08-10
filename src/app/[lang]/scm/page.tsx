"use client";

import React, { useState, useEffect, useMemo, Suspense } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { useAuth } from '@/contexts/AuthContext';
import { db } from '@/lib/firebase';
import { collection, query, getDocs, limit } from 'firebase/firestore';
import { useRouter } from 'next/navigation';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { 
  Package, 
  Truck, 
  RotateCcw, 
  AlertTriangle, 
  FileText, 
  CheckSquare, 
  ArrowRight, 
  Layers, 
  ClipboardCheck, 
  ShieldAlert,
  Boxes
} from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import TradeLcInfoWidget from "@/components/SCM/TradeLcInfoWidget";
import { ParcelTrackingModal } from "@/components/common/ParcelTrackingModal";
import { toast } from 'sonner';

function ScmDashboardContent() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { isDemoMode } = useFeatureFlags();
  const router = useLocalizedRouter();
  const [loading, setLoading] = useState(true);
  const [kpiData, setKpiData] = useState({
    shipmentsCount: 0,
    inboundPendingCount: 0,
    returnsCount: 0,
    qualityClaimsCount: 0,
  });

  useEffect(() => {
    if (!appUser?.company_code) return;
    
    if (isDemoMode) {
      setKpiData({
        shipmentsCount: 12,
        inboundPendingCount: 4,
        returnsCount: 2,
        qualityClaimsCount: 1,
      });
      setLoading(false);
      return;
    }
    
    const fetchKpi = async () => {
      setLoading(true);
      try {
        const cc = appUser.company_code;
        const [shipSnap, inSnap, retSnap, claimSnap] = await Promise.all([
          getDocs(query(collection(db, 'Companies', cc, 'Shipments'), limit(50))),
          getDocs(query(collection(db, 'Companies', cc, 'InboundOrders'), limit(50))),
          getDocs(query(collection(db, 'Companies', cc, 'Returns'), limit(50))),
          getDocs(query(collection(db, 'Companies', cc, 'QualityClaims'), limit(50))),
        ]);

        setKpiData({
          shipmentsCount: shipSnap.size,
          inboundPendingCount: inSnap.docs.filter(d => d.data().status === 'PENDING').length,
          returnsCount: retSnap.docs.filter(d => d.data().status === 'PENDING_RETURN').length,
          qualityClaimsCount: claimSnap.docs.filter(d => d.data().status === 'SUBMITTED').length,
        });
      } catch (err) {
        console.error("SCM KPI Fetch error:", err);
        toast.error("SCM 지표 데이터를 불러오는 중 오류가 발생했습니다.");
      } finally {
        setLoading(false);
      }
    };
    fetchKpi();
  }, [appUser?.company_code, isDemoMode]);

  const scmModules = [
    {
      title: "견적서 관리",
      desc: "거래처 수신 견적 검토 및 승인 수주 연동",
      icon: FileText,
      href: "/scm?tab=estimates",
      badge: "견적",
      color: "bg-blue-50 text-blue-600 border-blue-200 dark:bg-blue-900/30 dark:text-blue-400 dark:border-blue-800"
    },
    {
      title: "입고 및 검수",
      desc: "모바일 바코드 스캔 검수 및 입고 대장 가산",
      icon: CheckSquare,
      href: "/scm?tab=inbound",
      badge: "입고",
      color: "bg-indigo-50 text-indigo-600 border-indigo-200 dark:bg-indigo-900/30 dark:text-indigo-400 dark:border-indigo-800"
    },
    {
      title: "출하 및 배송추적",
      desc: "Zone/Col 피킹 동선 최적화 및 타임라인 추적",
      icon: Truck,
      href: "/scm?tab=shipments",
      badge: "출하",
      color: "bg-green-50 text-green-600 border-green-200 dark:bg-green-900/30 dark:text-green-400 dark:border-green-800"
    },
    {
      title: "반품 / 회수 심사",
      desc: "불량품 회수 상태 제어 및 환불 회계 승인",
      icon: RotateCcw,
      href: "/scm?tab=returns",
      badge: "반품",
      color: "bg-amber-50 text-amber-600 border-amber-200 dark:bg-amber-900/30 dark:text-amber-400 dark:border-amber-800"
    },
    {
      title: "재고 실사 / 조정",
      desc: "전산 실재고 차이분 잉여/감모 조정 전표",
      icon: ClipboardCheck,
      href: "/scm?tab=inventory-audit",
      badge: "실사",
      color: "bg-purple-50 text-purple-600 border-purple-200 dark:bg-purple-900/30 dark:text-purple-400 dark:border-purple-800"
    },
    {
      title: "품질 하자 클레임",
      desc: "부품 결함 심사 및 원천 제조사 클레임",
      icon: ShieldAlert,
      href: "/scm?tab=quality-claims",
      badge: "품질",
      color: "bg-red-50 text-red-600 border-red-200 dark:bg-red-900/30 dark:text-red-400 dark:border-red-800"
    }
  ];

  const [isTrackingModalOpen, setIsTrackingModalOpen] = useState(false);

  return (
    <div className="p-4 md:p-6 w-full max-w-7xl mx-auto space-y-6">
      {/* 상단 타이틀 헤더 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl p-6 flex flex-wrap items-center justify-between gap-4 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-3 bg-indigo-50 dark:bg-indigo-900/30 rounded-xl text-indigo-600">
            <Package className="w-7 h-7" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold text-gray-900 dark:text-white tracking-tight">{t('스마트 SCM & 물류 메인 대시보드')}</h1>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{t('입고, 출하, 배송추적, 반품 및 재고실사 통합 관리 센터')}</p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <button 
            onClick={() => setIsTrackingModalOpen(true)}
            className="px-3.5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1.5 transition"
          >
            <Truck className="w-4 h-4" /> {t('배송 추적')}</button>
          <button 
            onClick={() => router.push('/orders/estimates')}
            className="px-3.5 py-2.5 bg-neutral-800 hover:bg-neutral-900 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1.5 transition"
          >
            <FileText className="w-4 h-4" /> {t('견적서 관리함')}</button>
          <button 
            onClick={() => router.push('/orders/inbound/inspect')}
            className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1.5 transition"
          >
            <CheckSquare className="w-4 h-4" /> {t('바코드 검수 실행')}</button>
          <button 
            onClick={() => router.push('/orders/shipments/new')}
            className="px-4 py-2.5 bg-green-600 hover:bg-green-700 text-white font-bold rounded-xl text-xs shadow-sm flex items-center gap-1.5 transition"
          >
            <Truck className="w-4 h-4" /> {t('출하 지시서 작성')}</button>
        </div>
      </div>

      {isTrackingModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <ParcelTrackingModal onClose={() => setIsTrackingModalOpen(false)} />
        </div>
      )}

      {/* 물류 현황 KPI 요약 카드 4종 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div 
          onClick={() => router.push('/orders/shipments')}
          className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 hover:border-green-400 rounded-2xl p-5 shadow-sm hover:shadow-md cursor-pointer transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">{t('출하 & 배송 진행')}</span>
            <div className="p-2 bg-green-50 dark:bg-green-900/30 text-green-600 rounded-lg">
              <Truck className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-3">
            {loading ? '-' : `${kpiData.shipmentsCount}건`}
          </p>
          <span className="text-[11px] text-gray-400 mt-1 block">{t('실시간 피킹 동선 추적')}</span>
        </div>

        <div 
          onClick={() => router.push('/orders/inbound')}
          className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 hover:border-indigo-400 rounded-2xl p-5 shadow-sm hover:shadow-md cursor-pointer transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">{t('입고 검수 대기')}</span>
            <div className="p-2 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 rounded-lg">
              <CheckSquare className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-3">
            {loading ? '-' : `${kpiData.inboundPendingCount}건`}
          </p>
          <span className="text-[11px] text-indigo-500 mt-1 block">{t('모바일 검수 대기 중')}</span>
        </div>

        <div 
          onClick={() => router.push('/orders/returns')}
          className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 hover:border-amber-400 rounded-2xl p-5 shadow-sm hover:shadow-md cursor-pointer transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">{t('반품 / 회수 처리')}</span>
            <div className="p-2 bg-amber-50 dark:bg-amber-900/30 text-amber-600 rounded-lg">
              <RotateCcw className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-3">
            {loading ? '-' : `${kpiData.returnsCount}건`}
          </p>
          <span className="text-[11px] text-amber-500 mt-1 block">{t('회수 심사 대기 중')}</span>
        </div>

        <div 
          onClick={() => router.push('/orders/quality-claims')}
          className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 hover:border-red-400 rounded-2xl p-5 shadow-sm hover:shadow-md cursor-pointer transition-all"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-gray-500">{t('품질 하자 클레임')}</span>
            <div className="p-2 bg-red-50 dark:bg-red-900/30 text-red-600 rounded-lg">
              <AlertTriangle className="w-4 h-4" />
            </div>
          </div>
          <p className="text-2xl font-extrabold text-gray-900 dark:text-white mt-3">
            {loading ? '-' : `${kpiData.qualityClaimsCount}건`}
          </p>
          <span className="text-[11px] text-red-500 mt-1 block">{t('결함 원자재 심사 중')}</span>
        </div>
      </div>

      {/* SCM 물류 6대 핵심 모듈 그리드 */}
      <div className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900 dark:text-white flex items-center gap-2">
          <Boxes className="w-5 h-5 text-indigo-600" /> {t('SCM 물류 관리 주요 하위 기능')}</h2>
        
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {scmModules.map((mod) => {
            const IconComp = mod.icon;
            return (
              <div 
                key={mod.href}
                onClick={() => router.push(mod.href)}
                className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 hover:border-indigo-400 dark:hover:border-indigo-600 rounded-2xl p-5 shadow-sm hover:shadow-md transition-all cursor-pointer group flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <span className={`text-xs px-2.5 py-1 rounded-full font-bold border ${mod.color}`}>
                      {mod.badge}
                    </span>
                    <IconComp className="w-5 h-5 text-gray-400 group-hover:text-indigo-600 transition-colors" />
                  </div>
                  <h3 className="text-base font-bold text-gray-900 dark:text-white group-hover:text-indigo-600 transition-colors">
                    {mod.title}
                  </h3>
                  <p className="text-xs text-gray-500 dark:text-gray-400 mt-1 leading-relaxed">
                    {mod.desc}
                  </p>
                </div>

                <div className="mt-4 pt-3 border-t border-gray-100 dark:border-neutral-800 flex items-center justify-between text-xs font-semibold text-indigo-600 dark:text-indigo-400">
                  <span>{t('바로가기')}</span>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// 릴스형 스크롤에 통합될 SCM 하위 모듈들 임포트
import SnapScrollContainer from "@/components/common/SnapScrollContainer";
import Footer from "@/components/Footer";
import ScmClientWrapper from "./ScmClientWrapper";
import EstimatesContent from "@/app/[lang]/orders/estimates/page";
import PurchaseOrdersContent from "@/app/[lang]/orders/purchase-orders/page";
import SalesOrdersContent from "@/app/[lang]/orders/sales-orders/page";
import InboundContent from "@/app/[lang]/orders/inbound/page";
import ShipmentsContent from "@/app/[lang]/orders/shipments/page";
import ReturnsContent from "@/app/[lang]/orders/returns/page";
import AuditContent from "@/app/[lang]/orders/inventory-audit/page";
import ClaimsContent from "@/app/[lang]/orders/quality-claims/page";
import LogisticsPipelineBoard from "@/components/logistics/LogisticsPipelineBoard";
import { useSearchParams } from "next/navigation";

function ScmFeed() {
  const { t } = useLanguage();
  const searchParams = useSearchParams();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<string | null>(searchParams.get("tab"));

  useEffect(() => {
    if (typeof window !== "undefined") {
      const urlParams = new URLSearchParams(window.location.search);
      const currentTab = urlParams.get("tab");
      if (currentTab !== activeTab) {
        setActiveTab(currentTab);
      }
    }
  }, [searchParams]);

  const TAB_TO_FRAME: Record<string, string> = {
    estimates: "scm-estimates",
    "purchase-orders": "scm-purchase-orders",
    "sales-orders": "scm-sales-orders",
    inbound: "scm-inbound",
    shipments: "scm-shipments",
    returns: "scm-returns",
    "inventory-audit": "scm-inventory-audit",
    "quality-claims": "scm-quality-claims",
    pipeline: "scm-pipeline",
    trade: "scm-trade"
  };

  const initialId = useMemo(() => {
    if (activeTab && TAB_TO_FRAME[activeTab]) {
      return TAB_TO_FRAME[activeTab];
    }
    return "scm-dashboard";
  }, [activeTab]);

  const scmItems = [
    {
      id: "scm-dashboard",
      path: "/scm",
      content: <ScmDashboardContent />
    },
    {
      id: "scm-estimates",
      path: "/scm?tab=estimates",
      content: <div className="w-full bg-gray-50 dark:bg-neutral-950"><EstimatesContent /></div>
    },
    {
      id: "scm-purchase-orders",
      path: "/scm?tab=purchase-orders",
      content: <div className="w-full bg-gray-50 dark:bg-neutral-950"><PurchaseOrdersContent /></div>
    },
    {
      id: "scm-sales-orders",
      path: "/scm?tab=sales-orders",
      content: <div className="w-full bg-gray-50 dark:bg-neutral-950"><SalesOrdersContent /></div>
    },
    {
      id: "scm-inbound",
      path: "/scm?tab=inbound",
      content: <div className="w-full bg-gray-50 dark:bg-neutral-950"><InboundContent /></div>
    },
    {
      id: "scm-inventory-audit",
      path: "/scm?tab=inventory-audit",
      content: <div className="w-full bg-gray-50 dark:bg-neutral-950"><AuditContent /></div>
    },
    {
      id: "scm-pipeline",
      path: "/scm?tab=pipeline",
      content: <div className="w-full bg-gray-50 dark:bg-neutral-950 p-6"><LogisticsPipelineBoard /></div>
    },
    {
      id: "scm-shipments",
      path: "/scm?tab=shipments",
      content: <div className="w-full bg-gray-50 dark:bg-neutral-950"><ShipmentsContent /></div>
    },
    {
      id: "scm-returns",
      path: "/scm?tab=returns",
      content: <div className="w-full bg-gray-50 dark:bg-neutral-950"><ReturnsContent /></div>
    },
    {
      id: "scm-quality-claims",
      path: "/scm?tab=quality-claims",
      content: <div className="w-full bg-gray-50 dark:bg-neutral-950"><ClaimsContent /></div>
    },
    {
      id: "scm-trade",
      path: "/scm?tab=trade",
      content: <div className="w-full bg-gray-50 dark:bg-neutral-950 p-4 md:p-8"><TradeLcInfoWidget /></div>
    }
  ];

  const handleSnapChange = (id: string) => {
    const route = id.replace('scm-', '');
    const newUrl = route === 'dashboard' ? '/scm' : `/scm?tab=${route}`;
    if (window.location.pathname + window.location.search !== newUrl) {
      router.replace(newUrl, { scroll: false });
    }
  };

  return (
    <SnapScrollContainer initialId={initialId} onSnapChange={handleSnapChange}>
      {scmItems.map(item => (
        <section 
          key={item.id} 
          id={item.id} 
          className="w-full h-[100dvh] shrink-0 overflow-hidden" 
          style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
        >
          <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
            {item.content}
            <div className="h-[200px] shrink-0 w-full" />
          </main>
        </section>
      ))}
      <section id="scm-footer" className="w-full shrink-0 bg-gray-900" style={{ scrollSnapAlign: "end" }}>
        <Footer />
      </section>
    </SnapScrollContainer>
  );
}

export default function ScmPage() {
  const { t } = useLanguage();
  return (
    <SubscriptionGuard moduleId="scm">
      <Suspense fallback={<div className="p-8 text-center text-gray-500">{t('SCM 대시보드 로딩 중...')}</div>}>
        <ScmFeed />
      </Suspense>
    </SubscriptionGuard>
  );
}
